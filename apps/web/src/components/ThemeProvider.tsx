'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { flushSync } from 'react-dom';

export type ThemeId = 'alabaster' | 'paper' | 'obsidian' | 'midnight' | 'forest';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  tagline: string;
  mode: 'light' | 'dark';
  preview: {
    canvas: string;
    sidebar: string;
    surface: string;
    border: string;
    accent: string;
    primaryBtn: string;
    ink: string;
  };
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'alabaster',
    name: 'Alabaster Light',
    tagline: 'Crisp daylight neutral',
    mode: 'light',
    preview: {
      canvas: '#F7F8FA',
      sidebar: '#FFFFFF',
      surface: '#FFFFFF',
      border: '#EAECF0',
      accent: '#059669',
      primaryBtn: '#101828',
      ink: '#101828'
    }
  },
  {
    id: 'paper',
    name: 'Warm Paper',
    tagline: 'Soft editorial studio',
    mode: 'light',
    preview: {
      canvas: '#F6F4EF',
      sidebar: '#FDFCFA',
      surface: '#FDFCFA',
      border: '#E5DFD5',
      accent: '#0D9488',
      primaryBtn: '#1C1917',
      ink: '#1C1917'
    }
  },
  {
    id: 'obsidian',
    name: 'Obsidian Dark',
    tagline: 'True neutral precision',
    mode: 'dark',
    preview: {
      canvas: '#09090B',
      sidebar: '#111114',
      surface: '#111114',
      border: '#27272A',
      accent: '#10B981',
      primaryBtn: '#FAFAFA',
      ink: '#FAFAFA'
    }
  },
  {
    id: 'midnight',
    name: 'Midnight Graphite',
    tagline: 'Executive slate & cobalt',
    mode: 'dark',
    preview: {
      canvas: '#0B0E14',
      sidebar: '#121620',
      surface: '#121620',
      border: '#232B3B',
      accent: '#3B82F6',
      primaryBtn: '#3B82F6',
      ink: '#F3F5F8'
    }
  },
  {
    id: 'forest',
    name: 'Forest Slate',
    tagline: 'Private banking pine',
    mode: 'dark',
    preview: {
      canvas: '#070E0B',
      sidebar: '#0E1713',
      surface: '#0E1713',
      border: '#1E3229',
      accent: '#10B981',
      primaryBtn: '#10B981',
      ink: '#F2F7F4'
    }
  }
];

const THEME_STORAGE_KEY = 'hatlock_theme';
const LAST_DARK_KEY = 'hatlock_last_dark_theme';
const LAST_LIGHT_KEY = 'hatlock_last_light_theme';

export function isValidTheme(val: unknown): val is ThemeId {
  return typeof val === 'string' && THEMES.some((t) => t.id === val);
}

export function getThemeMeta(id: ThemeId): ThemeMeta {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

function applyDomTheme(id: ThemeId) {
  if (typeof document === 'undefined') return;
  const meta = getThemeMeta(id);
  document.documentElement.dataset.theme = id;
  document.documentElement.style.colorScheme = meta.mode;
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (updateCallback: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

interface ThemeContextValue {
  theme: ThemeId;
  activeThemeMeta: ThemeMeta;
  setTheme: (nextId: ThemeId, originEvent?: React.MouseEvent | MouseEvent) => void;
  toggleLightDark: (originEvent?: React.MouseEvent | MouseEvent) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>('alabaster');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (isValidTheme(saved)) {
        setThemeState(saved);
        applyDomTheme(saved);
      } else {
        applyDomTheme('alabaster');
      }
    } catch {
      applyDomTheme('alabaster');
    }
  }, []);

  const setTheme = useCallback(
    (nextId: ThemeId, originEvent?: React.MouseEvent | MouseEvent) => {
      if (!isValidTheme(nextId)) return;

      const nextMeta = getThemeMeta(nextId);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, nextId);
        if (nextMeta.mode === 'dark') {
          localStorage.setItem(LAST_DARK_KEY, nextId);
        } else {
          localStorage.setItem(LAST_LIGHT_KEY, nextId);
        }
      } catch {}

      if (nextId === document.documentElement.dataset.theme) {
        setThemeState(nextId);
        return;
      }

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      const doc = document as ViewTransitionDoc;

      // Determine ripple center from click event or fallback to element / top-right corner
      let x = window.innerWidth - 72;
      let y = 26;
      if (originEvent) {
        if (typeof originEvent.clientX === 'number' && (originEvent.clientX > 0 || originEvent.clientY > 0)) {
          x = originEvent.clientX;
          y = originEvent.clientY;
        } else if (originEvent.currentTarget instanceof HTMLElement) {
          const rect = originEvent.currentTarget.getBoundingClientRect();
          x = rect.left + rect.width / 2;
          y = rect.top + rect.height / 2;
        }
      }

      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      // Silky View Transitions API circular ripple animation
      if (doc.startViewTransition && !prefersReduced) {
        document.documentElement.dataset.themeTransition = 'ripple';
        try {
          const transition = doc.startViewTransition(() => {
            applyDomTheme(nextId);
            flushSync(() => {
              setThemeState(nextId);
            });
          });

          transition.ready
            .then(() => {
              document.documentElement.animate(
                {
                  clipPath: [
                    `circle(0px at ${x}px ${y}px)`,
                    `circle(${endRadius}px at ${x}px ${y}px)`
                  ]
                },
                {
                  duration: 540,
                  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  pseudoElement: '::view-transition-new(root)'
                }
              );
            })
            .catch(() => {});

          transition.finished
            .finally(() => {
              delete document.documentElement.dataset.themeTransition;
            });
          return;
        } catch {
          delete document.documentElement.dataset.themeTransition;
        }
      }

      // Graceful CSS crossfade fallback
      if (!prefersReduced) {
        document.documentElement.classList.add('theme-crossfade');
        applyDomTheme(nextId);
        setThemeState(nextId);
        window.setTimeout(() => {
          document.documentElement.classList.remove('theme-crossfade');
        }, 380);
      } else {
        applyDomTheme(nextId);
        setThemeState(nextId);
      }
    },
    []
  );

  const toggleLightDark = useCallback(
    (originEvent?: React.MouseEvent | MouseEvent) => {
      const currentMeta = getThemeMeta(theme);
      let target: ThemeId;
      try {
        if (currentMeta.mode === 'light') {
          const lastDark = localStorage.getItem(LAST_DARK_KEY);
          target = isValidTheme(lastDark) && getThemeMeta(lastDark).mode === 'dark' ? lastDark : 'obsidian';
        } else {
          const lastLight = localStorage.getItem(LAST_LIGHT_KEY);
          target = isValidTheme(lastLight) && getThemeMeta(lastLight).mode === 'light' ? lastLight : 'alabaster';
        }
      } catch {
        target = currentMeta.mode === 'light' ? 'obsidian' : 'alabaster';
      }
      setTheme(target, originEvent);
    },
    [theme, setTheme]
  );

  const activeThemeMeta = getThemeMeta(theme);

  return (
    <ThemeContext.Provider value={{ theme, activeThemeMeta, setTheme, toggleLightDark }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
