'use client';

import React, { useId } from 'react';

export type IdoLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type IdoLogoTone = 'theme' | 'dark' | 'light';

const SIZE_MAP: Record<IdoLogoSize, { mark: number; wordmark: string; gap: string; subtitle: string }> = {
  xs: { mark: 24, wordmark: 'text-[15px]', gap: 'gap-2', subtitle: 'text-[10px]' },
  sm: { mark: 28, wordmark: 'text-[17px]', gap: 'gap-2.5', subtitle: 'text-[10.5px]' },
  md: { mark: 32, wordmark: 'text-[19px]', gap: 'gap-2.5', subtitle: 'text-[11px]' },
  lg: { mark: 40, wordmark: 'text-[22px]', gap: 'gap-3', subtitle: 'text-[11.5px]' },
  xl: { mark: 48, wordmark: 'text-[26px]', gap: 'gap-3.5', subtitle: 'text-[12px]' }
};

function getToneColors(tone: IdoLogoTone) {
  if (tone === 'light') {
    return {
      bg: '#101828',
      stroke: '#FFFFFF',
      accent: '#10B981',
      ringStroke: 'rgba(16,24,40,0.08)',
      wordmarkClass: 'text-[#101828]',
      subtitleClass: 'text-[#667085]'
    };
  }
  if (tone === 'theme') {
    return {
      bg: 'var(--brand-mark-bg, #0C111D)',
      stroke: 'var(--brand-mark-stroke, #FFFFFF)',
      accent: 'var(--brand-mark-accent, #10B981)',
      ringStroke: 'rgba(255,255,255,0.16)',
      wordmarkClass: 'text-white',
      subtitleClass: 'text-slate-400'
    };
  }
  return {
    bg: '#0C111D',
    stroke: '#FFFFFF',
    accent: '#10B981',
    ringStroke: 'rgba(255,255,255,0.16)',
    wordmarkClass: 'text-white',
    subtitleClass: 'text-slate-400'
  };
}

export interface IdoMarkProps {
  size?: IdoLogoSize | number;
  tone?: IdoLogoTone;
  className?: string;
}

export function IdoMark({ size = 'sm', tone = 'dark', className = '' }: IdoMarkProps) {
  const rawId = useId();
  const sheenId = `ido-sheen-${rawId.replace(/:/g, '')}`;
  const px = typeof size === 'number' ? size : SIZE_MAP[size].mark;
  const colors = getToneColors(tone);

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={sheenId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Outer Squircle Emblem */}
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8.5" fill={colors.bg} />
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8.5" fill={`url(#${sheenId})`} />
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8.5" stroke={colors.ringStroke} strokeWidth="0.9" />

      {/* Left i beacon dot */}
      <circle cx="9.2" cy="9.4" r="2.05" fill={colors.accent} />

      {/* Left i vertical pillar stem */}
      <rect x="7.55" y="13.7" width="3.3" height="10.5" rx="1.65" fill={colors.stroke} />

      {/* Right interlocked d / o precision ring */}
      <circle cx="19.1" cy="18.8" r="3.9" stroke={colors.stroke} strokeWidth="3.1" fill="none" />

      {/* Right d vertical ascender stem */}
      <rect x="21.45" y="7.55" width="3.1" height="16.65" rx="1.55" fill={colors.stroke} />
    </svg>
  );
}

export interface IdoLogoProps {
  variant?: 'full' | 'mark';
  size?: IdoLogoSize;
  tone?: IdoLogoTone;
  subtitle?: string;
  className?: string;
}

export function IdoLogo({
  variant = 'full',
  size = 'sm',
  tone = 'dark',
  subtitle,
  className = ''
}: IdoLogoProps) {
  if (variant === 'mark') {
    return <IdoMark size={size} tone={tone} className={className} />;
  }

  const cfg = SIZE_MAP[size];
  const colors = getToneColors(tone);

  return (
    <span className={`inline-flex items-center ${cfg.gap} min-w-0 select-none ${className}`}>
      <IdoMark size={cfg.mark} tone={tone} />
      <span className="inline-flex flex-col min-w-0 leading-none">
        <span className={`font-display font-bold tracking-[-0.045em] leading-none ${cfg.wordmark} ${colors.wordmarkClass}`}>
          ido
        </span>
        {subtitle && (
          <span className={`font-medium leading-tight mt-0.5 truncate ${cfg.subtitle} ${colors.subtitleClass}`}>
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}

export default IdoLogo;
