'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Sun, Moon, Check } from './SolarIcons';
import { THEMES, ThemeMeta, useTheme } from './ThemeProvider';

function MiniThemePreview({ meta, size = 'sm' }: { meta: ThemeMeta; size?: 'sm' | 'md' }) {
  const { preview } = meta;
  const h = size === 'md' ? 'h-16' : 'h-10';
  const w = size === 'md' ? 'w-full' : 'w-14 shrink-0';

  return (
    <div
      className={`${w} ${h} rounded-md border overflow-hidden flex shadow-sm`}
      style={{ backgroundColor: preview.canvas, borderColor: preview.border }}
      aria-hidden="true"
    >
      {/* Mini sidebar */}
      <div
        className="w-[28%] h-full border-r p-1 flex flex-col gap-1"
        style={{ backgroundColor: preview.sidebar, borderColor: preview.border }}
      >
        <div className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: preview.primaryBtn }} />
        <div className="w-full h-1 rounded-full opacity-50" style={{ backgroundColor: preview.ink }} />
        <div className="w-3/4 h-1 rounded-full opacity-25" style={{ backgroundColor: preview.ink }} />
        <div className="w-4/5 h-1 rounded-full opacity-25" style={{ backgroundColor: preview.ink }} />
      </div>

      {/* Mini canvas */}
      <div className="flex-1 p-1.5 flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <div className="w-1/2 h-1.5 rounded-full opacity-75" style={{ backgroundColor: preview.ink }} />
          <div className="w-2 h-2 rounded-full" style={{ backgroundColor: preview.accent }} />
        </div>
        <div
          className="flex-1 rounded-[3px] border p-1 flex items-end gap-0.5"
          style={{ backgroundColor: preview.surface, borderColor: preview.border }}
        >
          <div className="w-1/4 h-[35%] rounded-[1px] opacity-30" style={{ backgroundColor: preview.accent }} />
          <div className="w-1/4 h-[60%] rounded-[1px] opacity-55" style={{ backgroundColor: preview.accent }} />
          <div className="w-1/4 h-[45%] rounded-[1px] opacity-40" style={{ backgroundColor: preview.accent }} />
          <div className="w-1/4 h-[90%] rounded-[1px]" style={{ backgroundColor: preview.accent }} />
        </div>
      </div>
    </div>
  );
}

export function ThemeSwitcherPopover({ align = 'right' }: { align?: 'left' | 'right' }) {
  const { theme, activeThemeMeta, setTheme, toggleLightDark } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const isDark = activeThemeMeta.mode === 'dark';

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="btn-ghost h-8 w-8 p-0 relative"
        title={`Theme: ${activeThemeMeta.name}`}
        aria-label="Change theme"
        aria-expanded={open}
      >
        <span
          key={theme}
          className="inline-flex items-center justify-center transition-transform duration-300"
        >
          {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </span>
        <span
          className="w-1.5 h-1.5 rounded-full absolute bottom-1.5 right-1.5 ring-1"
          style={{
            backgroundColor: activeThemeMeta.preview.accent,
            borderColor: 'var(--bg-surface)'
          }}
        />
      </button>

      {open && (
        <div
          className={`absolute ${
            align === 'right' ? 'right-0' : 'left-0'
          } mt-1.5 w-[288px] rounded-xl border overflow-hidden z-50`}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--shadow-dropdown)'
          }}
        >
          {/* Header with quick Light/Dark toggle */}
          <div
            className="px-3.5 py-2.5 border-b flex items-center justify-between"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-hairline)'
            }}
          >
            <div>
              <div className="text-xs font-semibold" style={{ color: 'var(--ink-primary)' }}>
                Appearance
              </div>
              <div className="text-[10.5px]" style={{ color: 'var(--ink-muted)' }}>
                {activeThemeMeta.name}
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => toggleLightDark(e)}
              className="btn-secondary h-7 px-2 text-[11px]"
              title="Quick toggle light / dark"
            >
              {isDark ? (
                <>
                  <Sun className="w-3 h-3" />
                  Light
                </>
              ) : (
                <>
                  <Moon className="w-3 h-3" />
                  Dark
                </>
              )}
            </button>
          </div>

          {/* 5 Curated Theme Cards */}
          <div className="p-1.5 space-y-1">
            {THEMES.map((meta) => {
              const active = meta.id === theme;
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={(e) => {
                    setTheme(meta.id, e);
                  }}
                  className="w-full p-2 rounded-lg flex items-center gap-2.5 text-left border transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--bg-hover)' : 'transparent',
                    borderColor: active ? 'var(--border-strong)' : 'transparent'
                  }}
                >
                  <MiniThemePreview meta={meta} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="text-xs font-medium truncate"
                        style={{ color: 'var(--ink-primary)' }}
                      >
                        {meta.name}
                      </span>
                      <span
                        className="text-[9.5px] uppercase tracking-wider px-1 py-0.5 rounded font-medium"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--ink-muted)',
                          border: '1px solid var(--border-hairline)'
                        }}
                      >
                        {meta.mode}
                      </span>
                    </div>
                    <div
                      className="text-[11px] truncate mt-0.5"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      {meta.tagline}
                    </div>
                  </div>
                  <div className="w-5 h-5 rounded-full flex items-center justify-center shrink-0">
                    {active && (
                      <span
                        className="w-4 h-4 rounded-full flex items-center justify-center"
                        style={{
                          backgroundColor: 'var(--btn-primary-bg)',
                          color: 'var(--btn-primary-fg)'
                        }}
                      >
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function ThemeGalleryGrid() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="metis-card p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
            Workspace Theme
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--ink-muted)' }}>
            Switch between daylight and executive dark palettes with live ripple transitions.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {THEMES.map((meta) => {
          const active = meta.id === theme;
          return (
            <button
              key={meta.id}
              type="button"
              onClick={(e) => setTheme(meta.id, e)}
              className="p-2.5 rounded-xl border text-left transition-all flex flex-col gap-2"
              style={{
                backgroundColor: active ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                borderColor: active ? 'var(--accent)' : 'var(--border-hairline)',
                boxShadow: active
                  ? '0 0 0 1px var(--accent)'
                  : 'var(--shadow-card)'
              }}
            >
              <MiniThemePreview meta={meta} size="md" />
              <div className="flex items-start justify-between gap-1.5">
                <div className="min-w-0">
                  <div
                    className="text-xs font-medium truncate"
                    style={{ color: 'var(--ink-primary)' }}
                  >
                    {meta.name}
                  </div>
                  <div
                    className="text-[10.5px] truncate mt-0.5"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    {meta.tagline}
                  </div>
                </div>
                {active && (
                  <span
                    className="w-4 h-4 rounded-full flex items-center justify-center shrink-0 mt-0.5"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: '#FFFFFF'
                    }}
                  >
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
