'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  User,
  Shield,
  Building,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Save,
  Lock,
  Phone,
  Mail,
  Briefcase,
  Cpu,
  BadgeCheck,
  Copy,
  Check,
  Laptop,
  MapPin,
  Eye,
  EyeOff,
  Sliders
} from '../../components/SolarIcons';
import { apiAuth, apiBusiness, UserProfile, BusinessProfile } from '../../lib/api';

function ProfileContent() {
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get('tab') as 'profile' | 'security' | 'business' | 'hardware') || 'profile';

  const [activeTab, setActiveTab] = useState<'profile' | 'security' | 'business' | 'hardware'>(initialTab);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [business, setBusiness] = useState<BusinessProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Password visibility
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  // Real 2FA TOTP enrollment/disable state
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUri: string; instructions: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  // Avatar accent picker
  const [avatarTheme, setAvatarTheme] = useState<'slate' | 'emerald' | 'blue' | 'amber'>('slate');

  // Form states
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    position: ''
  });

  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && ['profile', 'security', 'business', 'hardware'].includes(tabParam)) {
      setActiveTab(tabParam as any);
    }
  }, [searchParams]);

  const loadProfile = async () => {
    setLoading(true);
    try {
      const [data, bizRes] = await Promise.all([
        apiAuth.getProfile(),
        apiBusiness.get().catch(() => ({ business: null }))
      ]);
      setProfile(data);
      setBusiness(bizRes?.business || null);
      setFormData({
        firstName: data.employee?.firstName || '',
        lastName: data.employee?.lastName || '',
        email: data.email || '',
        phone: data.phone || '',
        position: data.employee?.position || ''
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to load profile.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await apiAuth.updateProfile({
        phone: formData.phone,
        firstName: formData.firstName,
        lastName: formData.lastName,
        position: formData.position
      });
      setFeedback({ type: 'success', message: 'Profile details saved.' });
      await loadProfile();
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update profile.' });
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setFeedback({ type: 'error', message: 'New passwords do not match.' });
      setSaving(false);
      return;
    }

    if (passwordData.newPassword.length < 8) {
      setFeedback({ type: 'error', message: 'Password must be at least 8 characters long.' });
      setSaving(false);
      return;
    }

    try {
      await apiAuth.changePassword({
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword
      });
      setFeedback({ type: 'success', message: 'Password updated successfully.' });
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => setFeedback(null), 5000);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update password.' });
    } finally {
      setSaving(false);
    }
  };

  const handleStartMfaSetup = async () => {
    setMfaBusy(true);
    setFeedback(null);
    try {
      const setup = await apiAuth.setupMfa();
      setMfaSetup(setup);
      setMfaCode('');
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Unable to start MFA setup.' });
    } finally {
      setMfaBusy(false);
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaBusy(true);
    setFeedback(null);
    try {
      await apiAuth.enableMfa(mfaCode.trim());
      setMfaSetup(null);
      setMfaCode('');
      setFeedback({ type: 'success', message: 'Two-factor authentication enabled.' });
      await loadProfile();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Invalid verification code.' });
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaBusy(true);
    setFeedback(null);
    try {
      await apiAuth.disableMfa(mfaDisablePassword, mfaDisableCode.trim());
      setMfaDisablePassword('');
      setMfaDisableCode('');
      setFeedback({ type: 'success', message: 'Two-factor authentication disabled.' });
      await loadProfile();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to disable MFA.' });
    } finally {
      setMfaBusy(false);
    }
  };

  const getAccentBorder = () => {
    switch (avatarTheme) {
      case 'emerald':
        return 'border-emerald-500/60 bg-emerald-950/40';
      case 'blue':
        return 'border-sky-500/60 bg-sky-950/40';
      case 'amber':
        return 'border-amber-500/60 bg-amber-950/40';
      case 'slate':
      default:
        return 'border-slate-700 bg-slate-800';
    }
  };

  const userInitials = profile?.email ? profile.email.slice(0, 2).toUpperCase() : 'AD';
  const displayName =
    formData.firstName || formData.lastName
      ? `${formData.firstName} ${formData.lastName}`.trim()
      : profile?.email?.split('@')[0] || 'Account';

  const workspaceName = business?.name || profile?.employee?.business?.name || 'Workspace';
  const workspaceId = business?.id || profile?.businessId || profile?.employee?.businessId || '';

  if (loading && !profile) {
    return (
      <div className="p-10 text-center text-xs text-slate-400">
        <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-2.5" />
        Loading account profile...
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-12">
      {/* Compact Profile Header */}
      <div className="metis-card p-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="relative shrink-0">
            <div
              className={`w-16 h-16 rounded-full border-2 ${getAccentBorder()} flex items-center justify-center text-white font-display font-semibold text-xl uppercase select-none`}
            >
              {userInitials}
            </div>
            <div
              title="Verified Account"
              className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-[#11151d] flex items-center justify-center border border-slate-800"
            >
              <Check className="w-3 h-3 text-emerald-400" />
            </div>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold text-white tracking-tight truncate">{displayName}</h1>
              <BadgeCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-slate-800 text-slate-300 border border-slate-700/70">
                {profile?.role?.replace('_', ' ') || 'USER'}
              </span>
              {(profile?.customRoles || []).map((cr) => (
                <span
                  key={cr.id}
                  className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                >
                  {cr.name}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1.5">
              <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                {profile?.email}
              </span>
              <span className="inline-flex items-center gap-1">
                <Building className="w-3.5 h-3.5 text-slate-500" />
                <span className="text-slate-200">{workspaceName}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px]">
                <Shield className="w-3.5 h-3.5 text-slate-500" />
                {profile?.mfaEnabled ? (
                  <span className="text-emerald-400">2FA Enabled</span>
                ) : (
                  <span className="text-amber-400">2FA Not Enabled</span>
                )}
              </span>
            </div>
          </div>

          <Link href="/employees?tab=workspace" className="btn-secondary shrink-0">
            <Sliders className="w-3.5 h-3.5" />
            Workspace Settings
          </Link>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-lg border flex items-center gap-2 text-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Compact Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-800/80 overflow-x-auto">
        {[
          { key: 'profile', label: 'Personal Details', icon: User },
          { key: 'security', label: 'Security & 2FA', icon: Lock },
          { key: 'business', label: 'Workspace Info', icon: Building },
          { key: 'hardware', label: 'Cryptography', icon: Cpu }
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as any)}
              className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-emerald-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PERSONAL DETAILS */}
      {activeTab === 'profile' && (
        <div className="space-y-4">
          <div className="metis-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-white">Avatar Accent</div>
              <p className="text-[11px] text-slate-400 mt-0.5">Choose a subtle border tone for your initials badge.</p>
            </div>
            <div className="flex items-center gap-2 bg-[#0a0c10] p-1.5 rounded-lg border border-slate-800 w-fit">
              {(['slate', 'emerald', 'blue', 'amber'] as const).map((tone) => (
                <button
                  key={tone}
                  type="button"
                  onClick={() => setAvatarTheme(tone)}
                  title={tone}
                  className={`w-5 h-5 rounded-full transition-opacity ${
                    tone === 'slate'
                      ? 'bg-slate-600'
                      : tone === 'emerald'
                      ? 'bg-emerald-600'
                      : tone === 'blue'
                      ? 'bg-sky-600'
                      : 'bg-amber-600'
                  } ${avatarTheme === tone ? 'ring-2 ring-white opacity-100' : 'opacity-50 hover:opacity-100'}`}
                />
              ))}
            </div>
          </div>

          <form onSubmit={handleProfileSubmit} className="metis-card p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">First Name</label>
                <input
                  type="text"
                  value={formData.firstName}
                  onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                  className="input-compact"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Last Name</label>
                <input
                  type="text"
                  value={formData.lastName}
                  onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                  className="input-compact"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Work Email</label>
                <input
                  type="email"
                  disabled
                  value={formData.email}
                  className="input-compact font-mono opacity-60 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3 h-3 text-slate-500" />
                    Phone Number
                  </span>
                </label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="+255 7XX XXX XXX"
                  className="input-compact font-mono"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="w-3 h-3 text-slate-500" />
                    Job Title / Position
                  </span>
                </label>
                <input
                  type="text"
                  value={formData.position}
                  onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                  placeholder="e.g. Operations Manager"
                  className="input-compact"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800/80 flex justify-end">
              <button type="submit" disabled={saving} className="btn-primary">
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: SECURITY & REAL 2FA */}
      {activeTab === 'security' && (
        <div className="space-y-4">
          <form onSubmit={handlePasswordSubmit} className="metis-card p-5 space-y-4">
            <div className="pb-3 border-b border-slate-800/80">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                Change Password
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Use at least 8 characters. Changing your password revokes other refresh sessions.
              </p>
            </div>

            <div className="max-w-md space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Current Password</label>
                <div className="relative">
                  <input
                    type={showCurrentPass ? 'text' : 'password'}
                    required
                    value={passwordData.currentPassword}
                    onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
                    className="input-compact pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPass(!showCurrentPass)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                  >
                    {showCurrentPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">New Password</label>
                <div className="relative">
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    required
                    value={passwordData.newPassword}
                    onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                    className="input-compact pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass(!showNewPass)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                  >
                    {showNewPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Confirm New Password</label>
                <div className="relative">
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    required
                    value={passwordData.confirmPassword}
                    onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                    className="input-compact pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPass(!showConfirmPass)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                  >
                    {showConfirmPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800/80 flex justify-end">
              <button type="submit" disabled={saving} className="btn-primary">
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>

          {/* Real TOTP Two-Factor Authentication */}
          <div className="metis-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-slate-800 border border-slate-700/80 text-emerald-400">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">Two-Factor Authentication (TOTP)</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Protect sign-ins with Google Authenticator, Authy, or 1Password.
                  </p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium border w-fit ${
                  profile?.mfaEnabled
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                }`}
              >
                {profile?.mfaEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </div>

            {!profile?.mfaEnabled ? (
              !mfaSetup ? (
                <div className="pt-2 border-t border-slate-800/80 flex justify-end">
                  <button
                    type="button"
                    onClick={handleStartMfaSetup}
                    disabled={mfaBusy}
                    className="btn-primary"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    {mfaBusy ? 'Preparing...' : 'Enable 2FA'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleEnableMfa} className="pt-3 border-t border-slate-800/80 space-y-3 max-w-md">
                  <p className="text-[11px] text-slate-300 leading-relaxed">{mfaSetup.instructions}</p>
                  <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                        Setup Key
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(mfaSetup.secret);
                          setCopiedSecret(true);
                          setTimeout(() => setCopiedSecret(false), 2500);
                        }}
                        className="text-[11px] text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1"
                      >
                        {copiedSecret ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedSecret ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <div className="font-mono text-xs text-white break-all">{mfaSetup.secret}</div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      6-Digit Authenticator Code
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="123456"
                      className="input-compact font-mono tracking-widest"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="submit" disabled={mfaBusy || mfaCode.length !== 6} className="btn-primary">
                      Confirm &amp; Enable
                    </button>
                    <button type="button" onClick={() => setMfaSetup(null)} className="btn-ghost">
                      Cancel
                    </button>
                  </div>
                </form>
              )
            ) : (
              <form onSubmit={handleDisableMfa} className="pt-3 border-t border-slate-800/80 space-y-3 max-w-md">
                <div className="text-[11px] text-slate-400">
                  To disable 2FA, confirm your account password and a current 6-digit code.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="password"
                    required
                    value={mfaDisablePassword}
                    onChange={(e) => setMfaDisablePassword(e.target.value)}
                    placeholder="Account password"
                    className="input-compact"
                  />
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={mfaDisableCode}
                    onChange={(e) => setMfaDisableCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="6-digit code"
                    className="input-compact font-mono tracking-widest"
                  />
                </div>
                <button type="submit" disabled={mfaBusy} className="btn-danger">
                  Disable 2FA
                </button>
              </form>
            )}
          </div>

          {/* Current Session */}
          <div className="metis-card p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Laptop className="w-4 h-4 text-slate-400" />
              <div>
                <div className="text-xs font-medium text-white">Current Browser Session</div>
                <div className="text-[11px] text-slate-500 font-mono">
                  ES256 signed JWT
                  {profile?.lastLoginAt ? ` • Last login ${new Date(profile.lastLoginAt).toLocaleString()}` : ''}
                </div>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              ACTIVE
            </span>
          </div>
        </div>
      )}

      {/* TAB 3: WORKSPACE INFO */}
      {activeTab === 'business' && (
        <div className="metis-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="text-sm font-semibold text-white">Workspace &amp; Tenancy</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">Live organization details stored in PostgreSQL.</p>
            </div>
            <Link href="/employees?tab=workspace" className="btn-secondary">
              Edit Settings
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800/80">
              <div className="text-[10.5px] uppercase text-slate-500 font-semibold">Organization Name</div>
              <div className="text-sm font-semibold text-white mt-1">{workspaceName}</div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800/80">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] uppercase text-slate-500 font-semibold">Tenant UUID</span>
                {workspaceId && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(workspaceId);
                      setCopiedId(true);
                      setTimeout(() => setCopiedId(false), 2500);
                    }}
                    className="text-[11px] text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1"
                  >
                    {copiedId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedId ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
              <div className="text-[11px] font-mono text-slate-300 truncate mt-1">{workspaceId || '—'}</div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800/80">
              <div className="text-[10.5px] uppercase text-slate-500 font-semibold">Support Contact</div>
              <div className="text-slate-200 mt-1 font-mono text-[11px]">
                {business?.email || '—'} {business?.phone ? `• ${business.phone}` : ''}
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800/80">
              <div className="text-[10.5px] uppercase text-slate-500 font-semibold">Location</div>
              <div className="text-slate-200 mt-1 inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                {[business?.address, business?.city, business?.country].filter(Boolean).join(', ') || '—'}
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800/80">
              <div className="text-[10.5px] uppercase text-slate-500 font-semibold">Subscription Plan</div>
              <div className="text-slate-200 mt-1">
                {business?.subscription?.plan?.name || 'Enterprise'} •{' '}
                <span className="text-emerald-400">{business?.subscription?.status || business?.status || 'ACTIVE'}</span>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800/80">
              <div className="text-[10.5px] uppercase text-slate-500 font-semibold">Effective Permissions</div>
              <div className="text-slate-200 mt-1 tabular-nums">
                {profile?.isWildcardAccess
                  ? 'Full tenant permissions'
                  : `${profile?.permissions?.length || 0} granted permissions`}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CRYPTOGRAPHY */}
      {activeTab === 'hardware' && (
        <div className="metis-card p-5 space-y-3">
          <div className="pb-3 border-b border-slate-800/80">
            <h2 className="text-sm font-semibold text-white">Security &amp; Signing Subsystem</h2>
            <p className="text-[11px] text-slate-400 mt-0.5">Active cryptographic controls securing tenant commands.</p>
          </div>

          {[
            {
              title: 'Command Signing Curve',
              desc: 'Every lock, unlock, and Android policy lease is signed with ECDSA P-256 (SHA-256).',
              badge: 'ES256',
              icon: Shield
            },
            {
              title: 'Offline Unlock Vouchers',
              desc: 'Single-use HMAC-SHA256 12-digit codes with monotonic anti-replay counters.',
              badge: 'Active',
              icon: KeyRound
            },
            {
              title: 'Tenant Isolation',
              desc: 'Strict businessId verification on every staff, agent, and MDM API request.',
              badge: 'Enforced',
              icon: Lock
            }
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-3.5 rounded-lg bg-slate-950 border border-slate-800/80 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-emerald-400 shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white">{item.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{item.desc}</div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                  {item.badge}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ProfilePage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-10 text-center text-xs text-slate-400">
          <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-2.5" />
          Loading administrative profile...
        </div>
      }
    >
      <ProfileContent />
    </React.Suspense>
  );
}
