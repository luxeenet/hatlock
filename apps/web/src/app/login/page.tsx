'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  CreditCard,
  Users
} from '../../components/SolarIcons';
import { API_BASE } from '../../lib/api';
import { ThemeSwitcherPopover } from '../../components/ThemeSwitcher';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('expired') === '1') {
      setError('Your session has expired. Please sign in again.');
    }
  }, [searchParams]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password })
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.message || data.error || 'Invalid email or password.');
      }

      if (!data.accessToken || !data.user) {
        throw new Error('Invalid authentication response from server.');
      }

      localStorage.setItem('hatlock_token', data.accessToken);
      if (data.refreshToken) {
        localStorage.setItem('hatlock_refresh_token', data.refreshToken);
      }
      localStorage.setItem('hatlock_user', JSON.stringify(data.user));

      setSuccess('Signed in. Redirecting…');
      setTimeout(() => router.push('/'), 400);
    } catch (err: any) {
      if (err.name === 'TypeError' || err.message.includes('fetch') || err.message.includes('Failed to fetch')) {
        setError('Unable to reach the authentication service. Check your connection.');
      } else {
        setError(err.message || 'Invalid email or password.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      {/* Left: Crisp Minimal Sign-In */}
      <div className="flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors"
              style={{ backgroundColor: 'var(--brand-mark-bg)' }}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 1.5L13.5 4V8.5C13.5 11.7 11.1 13.9 8 14.8C4.9 13.9 2.5 11.7 2.5 8.5V4L8 1.5Z" stroke="var(--brand-mark-stroke)" strokeWidth="1.5" strokeLinejoin="round" />
                <circle cx="8" cy="7.5" r="1.5" fill="var(--brand-mark-accent)" />
                <path d="M8 9V11.2" stroke="var(--brand-mark-accent)" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
            <span className="font-display font-semibold text-[15px] text-[#101828] tracking-[-0.02em]">
              HatLock
            </span>
            <span className="text-[10px] font-semibold tracking-wider px-1.5 py-0.5 rounded bg-[#F2F4F7] text-[#475467] border border-[#EAECF0]">
              PRO
            </span>
          </div>
          <ThemeSwitcherPopover align="right" />
        </div>

        <div className="w-full max-w-[360px] mx-auto py-12">
          <h1 className="font-display text-2xl font-semibold text-[#101828] tracking-[-0.025em]">
            Sign in to your account
          </h1>
          <p className="text-[13px] text-[#667085] mt-1.5">
            Enter your work email and password to access your workspace.
          </p>

          {error && (
            <div className="mt-5 px-3 py-2.5 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="mt-5 px-3 py-2.5 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#344054] mb-1.5">
                Work email
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#D0D5DD] text-sm text-[#101828] placeholder-[#98A2B3] focus:outline-none focus:border-[#101828] focus:ring-2 focus:ring-[#101828]/10 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#344054] mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#D0D5DD] text-sm text-[#101828] placeholder-[#98A2B3] focus:outline-none focus:border-[#101828] focus:ring-2 focus:ring-[#101828]/10 transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 rounded-lg bg-[#101828] hover:bg-[#1D2939] disabled:opacity-50 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 shadow-[0_1px_2px_rgba(16,24,40,0.08)]"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <div className="text-xs text-[#98A2B3]">
          &copy; {new Date().getFullYear()} Luxeenet · HatLock Device Financing Platform
        </div>
      </div>

      {/* Right: Architectural Editorial Showcase Panel */}
      <div
        className="theme-lock-dark hidden lg:flex flex-col justify-between p-14 bg-[#0C111D] text-white relative overflow-hidden"
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)',
          backgroundSize: '24px 24px'
        }}
      >
        <div className="flex items-center gap-2 text-xs text-[#98A2B3]">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          Multi-tenant asset financing &amp; device control
        </div>

        <div className="max-w-md space-y-8">
          <div className="space-y-3">
            <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] leading-[1.15] text-white">
              Financial control for every financed device.
            </h2>
            <p className="text-sm text-[#98A2B3] leading-relaxed">
              Manage hire-purchase schedules, mobile money settlements, and signed remote lock policies from one calm workspace.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] divide-y divide-white/10">
            <div className="p-4 flex items-center gap-3.5">
              <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400 shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-white">Automated Payment Sync</div>
                <div className="text-[11px] text-[#98A2B3] mt-0.5">
                  Instant HatPesa &amp; SonicPesa webhook reconciliation
                </div>
              </div>
            </div>

            <div className="p-4 flex items-center gap-3.5">
              <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400 shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-white">ECDSA P-256 Policy Signing</div>
                <div className="text-[11px] text-[#98A2B3] mt-0.5">
                  Hardware-backed lock/unlock &amp; offline unlock vouchers
                </div>
              </div>
            </div>

            <div className="p-4 flex items-center gap-3.5">
              <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400 shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-medium text-white">Custom Roles &amp; Permissions</div>
                <div className="text-[11px] text-[#98A2B3] mt-0.5">
                  Branch-scoped access for staff, managers, and field agents
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-[#667085] font-mono">
          ido.luxeenet.com · ES256 Authenticated
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center text-xs text-[#667085]">Loading…</div>}>
      <LoginForm />
    </Suspense>
  );
}
