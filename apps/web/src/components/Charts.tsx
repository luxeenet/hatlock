'use client';

import React, { useMemo, useState } from 'react';
import { PaymentTransaction } from '../lib/api';

interface BucketPoint {
  key: string;
  label: string;
  fullDate: string;
  amount: number;
  count: number;
}

function formatCompactTZS(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(val % 1_000_000 === 0 ? 0 : 1)}M`;
  if (val >= 1_000) return `${Math.round(val / 1_000)}K`;
  return String(Math.round(val));
}

export function CollectionsAreaChart({ payments }: { payments: PaymentTransaction[] }) {
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const buckets = useMemo<BucketPoint[]>(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const stepDays = range === 90 ? 6 : range === 30 ? 2 : 1;
    const count = Math.ceil(range / stepDays);
    const list: BucketPoint[] = [];

    for (let i = count - 1; i >= 0; i--) {
      const start = new Date(now);
      start.setDate(now.getDate() - (i + 1) * stepDays + 1);
      const end = new Date(now);
      end.setDate(now.getDate() - i * stepDays);
      end.setHours(23, 59, 59, 999);

      const label = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const fullDate =
        stepDays === 1
          ? label
          : `${label} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

      let amount = 0;
      let txCount = 0;
      for (const p of payments) {
        const s = String(p.status);
        if (s !== 'SUCCESS' && s !== 'COMPLETED') continue;
        const d = new Date(p.createdAt);
        if (d >= start && d <= end) {
          amount += Number(p.amountTZS) || 0;
          txCount += 1;
        }
      }

      list.push({
        key: start.toISOString().slice(0, 10),
        label,
        fullDate,
        amount,
        count: txCount
      });
    }
    return list;
  }, [payments, range]);

  const totalInRange = useMemo(() => buckets.reduce((acc, b) => acc + b.amount, 0), [buckets]);
  const txInRange = useMemo(() => buckets.reduce((acc, b) => acc + b.count, 0), [buckets]);

  const width = 640;
  const height = 220;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const rawMax = Math.max(...buckets.map((b) => b.amount), 0);
  const niceMax = rawMax > 0 ? Math.ceil(rawMax / 100_000) * 100_000 || rawMax * 1.2 : 100_000;

  const coords = buckets.map((b, i) => {
    const x = buckets.length > 1 ? padLeft + (i / (buckets.length - 1)) * plotW : padLeft + plotW / 2;
    const y = padTop + plotH - (b.amount / niceMax) * plotH;
    return { x, y, ...b };
  });

  const linePath = coords.length
    ? coords
        .map((pt, i) => {
          if (i === 0) return `M ${pt.x} ${pt.y}`;
          const prev = coords[i - 1];
          const cpx = (prev.x + pt.x) / 2;
          return `C ${cpx} ${prev.y}, ${cpx} ${pt.y}, ${pt.x} ${pt.y}`;
        })
        .join(' ')
    : '';

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x} ${padTop + plotH} L ${coords[0].x} ${padTop + plotH} Z`
      : '';

  const gridLevels = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoverIdx !== null ? coords[hoverIdx] : null;
  const xLabelStep = Math.max(1, Math.ceil(coords.length / 6));

  return (
    <div className="surface-card p-5 flex flex-col h-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-[14px] font-semibold text-[#101828]">Collections Trend</h2>
          <div className="flex items-baseline gap-2.5 mt-1">
            <span className="text-xl font-semibold text-[#101828] tabular-nums tracking-tight">
              TZS {totalInRange.toLocaleString()}
            </span>
            <span className="text-xs text-[#667085] tabular-nums">
              {txInRange} settled {txInRange === 1 ? 'payment' : 'payments'}
            </span>
          </div>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F2F4F7] border border-[#EAECF0] w-fit">
          {([7, 30, 90] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`h-7 px-2.5 rounded-md text-xs font-medium transition-all ${
                range === r
                  ? 'bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.06)]'
                  : 'text-[#667085] hover:text-[#101828]'
              }`}
            >
              {r}D
            </button>
          ))}
        </div>
      </div>

      <div className="relative w-full flex-1 min-h-[210px]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="hatlock-emerald-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--chart-accent)', stopOpacity: 0.18 }} />
              <stop offset="100%" style={{ stopColor: 'var(--chart-accent)', stopOpacity: 0 }} />
            </linearGradient>
          </defs>

          {/* Horizontal dashed gridlines */}
          {gridLevels.map((lvl) => {
            const y = padTop + plotH - lvl * plotH;
            const val = lvl * niceMax;
            return (
              <g key={lvl}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--chart-grid)"
                  strokeDasharray={lvl === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--ink-subtle)"
                  fontSize="10"
                  fontFamily="Inter, sans-serif"
                >
                  {rawMax === 0 && lvl > 0 ? '' : formatCompactTZS(val)}
                </text>
              </g>
            );
          })}

          {/* Subtle vertical bars behind curve */}
          {coords.map((pt) => {
            const barH = Math.max(0, padTop + plotH - pt.y);
            if (barH <= 0) return null;
            return (
              <rect
                key={`bar-${pt.key}`}
                x={pt.x - 4}
                y={pt.y}
                width={8}
                height={barH}
                rx={2}
                style={{ fill: 'var(--chart-accent)' }}
                fillOpacity="0.08"
              />
            );
          })}

          {/* Area & Line */}
          {areaPath && <path d={areaPath} fill="url(#hatlock-emerald-fill)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="var(--chart-accent)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* X-axis labels */}
          {coords.map((pt, i) => {
            if (i % xLabelStep !== 0 && i !== coords.length - 1) return null;
            return (
              <text
                key={`lbl-${pt.key}`}
                x={pt.x}
                y={height - 8}
                textAnchor="middle"
                fill="var(--ink-subtle)"
                fontSize="10"
                fontFamily="Inter, sans-serif"
              >
                {pt.label}
              </text>
            );
          })}

          {/* Hover vertical guide & active dot */}
          {hovered && (
            <g>
              <line
                x1={hovered.x}
                y1={padTop}
                x2={hovered.x}
                y2={padTop + plotH}
                stroke="var(--border-strong)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <circle cx={hovered.x} cy={hovered.y} r="5" fill="var(--bg-surface)" stroke="var(--chart-accent)" strokeWidth="2.5" />
            </g>
          )}

          {/* Invisible hit zones for smooth hover */}
          {coords.map((pt, i) => {
            const segW = coords.length > 1 ? plotW / (coords.length - 1) : plotW;
            return (
              <rect
                key={`hit-${pt.key}`}
                x={pt.x - segW / 2}
                y={padTop}
                width={segW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
                className="cursor-crosshair"
              />
            );
          })}
        </svg>

        {/* Tooltip */}
        {hovered && (
          <div
            className="pointer-events-none absolute top-1 z-10 px-2.5 py-1.5 rounded-lg text-[11px] shadow-dropdown whitespace-nowrap"
            style={{
              backgroundColor: 'var(--chart-tooltip-bg)',
              color: 'var(--chart-tooltip-fg)',
              left: `${Math.min(72, Math.max(8, (hovered.x / width) * 100))}%`
            }}
          >
            <div className="font-medium" style={{ color: 'var(--chart-tooltip-muted)' }}>{hovered.fullDate}</div>
            <div className="font-semibold tabular-nums mt-0.5">
              TZS {hovered.amount.toLocaleString()}
              <span className="font-normal opacity-75 ml-1.5">({hovered.count})</span>
            </div>
          </div>
        )}

        {rawMax === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-6">
            <span className="px-3 py-1 rounded-full bg-[#F9FAFB] border border-[#EAECF0] text-xs text-[#667085]">
              No settled payments in the last {range} days
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

interface FleetSegment {
  label: string;
  value: number;
  color: string;
}

export function FleetDonutChart({
  available,
  active,
  grace,
  restricted,
  owned,
  osLine,
  pendingCommands
}: {
  available: number;
  active: number;
  grace: number;
  restricted: number;
  owned: number;
  osLine: string;
  pendingCommands: number;
}) {
  const segments: FleetSegment[] = [
    { label: 'Active', value: active, color: '#059669' },
    { label: 'Available', value: available, color: '#98A2B3' },
    { label: 'Grace period', value: grace, color: '#F59E0B' },
    { label: 'Locked', value: restricted, color: '#DC2626' },
    { label: 'Customer owned', value: owned, color: '#2563EB' }
  ];

  const total = segments.reduce((s, x) => s + x.value, 0);
  const radius = 50;
  const stroke = 12;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const arcs = segments
    .filter((s) => s.value > 0)
    .map((seg) => {
      const frac = seg.value / Math.max(1, total);
      const dashLen = Math.max(0, frac * circumference - (segments.filter((x) => x.value > 0).length > 1 ? 2 : 0));
      const offset = -cumulative * circumference;
      cumulative += frac;
      return { ...seg, dashLen, offset };
    });

  return (
    <div className="surface-card p-5 flex flex-col justify-between h-full">
      <div>
        <h2 className="text-[14px] font-semibold text-[#101828]">Fleet Breakdown</h2>
        <p className="text-xs text-[#667085] mt-0.5">Live device status distribution</p>

        <div className="flex items-center justify-center my-5">
          <div className="relative w-[132px] h-[132px]">
            <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke="var(--chart-track)"
                strokeWidth={stroke}
              />
              {arcs.map((a) => (
                <circle
                  key={a.label}
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={stroke}
                  strokeDasharray={`${a.dashLen} ${circumference}`}
                  strokeDashoffset={a.offset}
                  strokeLinecap="butt"
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-semibold text-[#101828] tabular-nums leading-none">
                {total}
              </span>
              <span className="text-[10.5px] text-[#667085] mt-1">Devices</span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          {segments.map((seg) => {
            const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
            return (
              <div key={seg.label} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-[#344054]">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span>{seg.label}</span>
                </div>
                <div className="tabular-nums flex items-center gap-2">
                  <span className="font-medium text-[#101828]">{seg.value}</span>
                  <span className="text-[#98A2B3] w-8 text-right">{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-[#EAECF0] flex items-center justify-between gap-2 text-[11px] text-[#667085]">
        <span className="truncate">{osLine}</span>
        <span className="tabular-nums shrink-0">
          {pendingCommands} queued
        </span>
      </div>
    </div>
  );
}
