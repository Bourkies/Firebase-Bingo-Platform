import type { ThemeMode } from '../types/ui';

export type EventAccentPresetId =
  | 'default'
  | 'deep_ocean'
  | 'crimson'
  | 'royal_gold'
  | 'emerald'
  | 'violet'
  | 'ember'
  | 'ice_quartz';

export const EVENT_THEME_CSS_KEYS = [
  '--accent-primary',
  '--accent-secondary',
  '--accent-gradient',
  '--accent-glow',
  '--accent-text',
  '--border-active',
  '--bg-app',
  '--bg-surface',
  '--bg-surface-elevated',
] as const;

export interface EventAccentThemeTokens {
  accentPrimary: string;
  accentSecondary: string;
  accentGradient: string;
  accentGlow: string;
  accentText: string;
  borderActive: string;
  tintBgApp: string;
  tintBgSurface: string;
  tintBgElevated: string;
}

export interface EventAccentPreset {
  id: EventAccentPresetId;
  label: string;
  swatchPrimary: string;
  swatchSecondary: string;
  themes: Record<ThemeMode, EventAccentThemeTokens> | null;
}

export const EVENT_ACCENT_PRESETS: readonly EventAccentPreset[] = [
  {
    id: 'default',
    label: 'Theme Default',
    swatchPrimary: '#00d2ff',
    swatchSecondary: '#3a7bd5',
    themes: null,
  },
  {
    id: 'deep_ocean',
    label: 'Deep Ocean',
    swatchPrimary: '#14b8a6',
    swatchSecondary: '#2563eb',
    themes: {
      dark: {
        accentPrimary: '#2dd4bf',
        accentSecondary: '#2563eb',
        accentGradient: 'linear-gradient(135deg, #14b8a6 0%, #2563eb 100%)',
        accentGlow: 'rgba(20, 184, 166, 0.28)',
        accentText: '#0f172a',
        borderActive: '#2dd4bf',
        tintBgApp: '#09151c',
        tintBgSurface: '#10202a',
        tintBgElevated: '#172d3a',
      },
      light: {
        accentPrimary: '#0f766e',
        accentSecondary: '#1d4ed8',
        accentGradient: 'linear-gradient(135deg, #0d9488 0%, #1d4ed8 100%)',
        accentGlow: 'rgba(13, 148, 136, 0.2)',
        accentText: '#ffffff',
        borderActive: '#0f766e',
        tintBgApp: '#eff7f9',
        tintBgSurface: '#f8fcfd',
        tintBgElevated: '#e6f2f5',
      },
      australian: {
        accentPrimary: '#2dd4bf',
        accentSecondary: '#0284c7',
        accentGradient: 'linear-gradient(135deg, #14b8a6 0%, #0284c7 100%)',
        accentGlow: 'rgba(45, 212, 191, 0.26)',
        accentText: '#0f172a',
        borderActive: '#2dd4bf',
        tintBgApp: '#10231e',
        tintBgSurface: '#17322b',
        tintBgElevated: '#1f4239',
      },
    },
  },
  {
    id: 'crimson',
    label: 'Zamorak Crimson',
    swatchPrimary: '#ef4444',
    swatchSecondary: '#be123c',
    themes: {
      dark: {
        accentPrimary: '#f87171',
        accentSecondary: '#e11d48',
        accentGradient: 'linear-gradient(135deg, #ef4444 0%, #be123c 100%)',
        accentGlow: 'rgba(239, 68, 68, 0.28)',
        accentText: '#ffffff',
        borderActive: '#f87171',
        tintBgApp: '#160d10',
        tintBgSurface: '#221419',
        tintBgElevated: '#2e1b22',
      },
      light: {
        accentPrimary: '#dc2626',
        accentSecondary: '#be123c',
        accentGradient: 'linear-gradient(135deg, #dc2626 0%, #be123c 100%)',
        accentGlow: 'rgba(220, 38, 38, 0.18)',
        accentText: '#ffffff',
        borderActive: '#dc2626',
        tintBgApp: '#f9f2f3',
        tintBgSurface: '#fffafa',
        tintBgElevated: '#f5e8ea',
      },
      australian: {
        accentPrimary: '#fb7185',
        accentSecondary: '#e11d48',
        accentGradient: 'linear-gradient(135deg, #f43f5e 0%, #be123c 100%)',
        accentGlow: 'rgba(244, 63, 94, 0.26)',
        accentText: '#ffffff',
        borderActive: '#fb7185',
        tintBgApp: '#1c1d18',
        tintBgSurface: '#282620',
        tintBgElevated: '#343028',
      },
    },
  },
  {
    id: 'royal_gold',
    label: 'Royal Gold',
    swatchPrimary: '#f59e0b',
    swatchSecondary: '#b45309',
    themes: {
      dark: {
        accentPrimary: '#fbbf24',
        accentSecondary: '#d97706',
        accentGradient: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)',
        accentGlow: 'rgba(245, 158, 11, 0.28)',
        accentText: '#0f172a',
        borderActive: '#fbbf24',
        tintBgApp: '#14110b',
        tintBgSurface: '#201b12',
        tintBgElevated: '#2c2518',
      },
      light: {
        accentPrimary: '#b45309',
        accentSecondary: '#92400e',
        accentGradient: 'linear-gradient(135deg, #d97706 0%, #92400e 100%)',
        accentGlow: 'rgba(217, 119, 6, 0.2)',
        accentText: '#ffffff',
        borderActive: '#b45309',
        tintBgApp: '#f8f5ee',
        tintBgSurface: '#fffdf8',
        tintBgElevated: '#f2ecdf',
      },
      australian: {
        accentPrimary: '#fbbf24',
        accentSecondary: '#d97706',
        accentGradient: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
        accentGlow: 'rgba(245, 158, 11, 0.28)',
        accentText: '#152218',
        borderActive: '#fbbf24',
        tintBgApp: '#172116',
        tintBgSurface: '#223120',
        tintBgElevated: '#2d4129',
      },
    },
  },
  {
    id: 'emerald',
    label: 'Guthix Emerald',
    swatchPrimary: '#10b981',
    swatchSecondary: '#047857',
    themes: {
      dark: {
        accentPrimary: '#34d399',
        accentSecondary: '#059669',
        accentGradient: 'linear-gradient(135deg, #10b981 0%, #047857 100%)',
        accentGlow: 'rgba(16, 185, 129, 0.28)',
        accentText: '#0f172a',
        borderActive: '#34d399',
        tintBgApp: '#0b1512',
        tintBgSurface: '#12221d',
        tintBgElevated: '#193028',
      },
      light: {
        accentPrimary: '#047857',
        accentSecondary: '#065f46',
        accentGradient: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
        accentGlow: 'rgba(5, 150, 105, 0.2)',
        accentText: '#ffffff',
        borderActive: '#047857',
        tintBgApp: '#eef7f4',
        tintBgSurface: '#f7fcf9',
        tintBgElevated: '#e2f1ec',
      },
      australian: {
        accentPrimary: '#4ade80',
        accentSecondary: '#10b981',
        accentGradient: 'linear-gradient(135deg, #22c55e 0%, #059669 100%)',
        accentGlow: 'rgba(34, 197, 94, 0.26)',
        accentText: '#0f172a',
        borderActive: '#4ade80',
        tintBgApp: '#112217',
        tintBgSurface: '#193322',
        tintBgElevated: '#23452f',
      },
    },
  },
  {
    id: 'violet',
    label: 'Ancient Violet',
    swatchPrimary: '#8b5cf6',
    swatchSecondary: '#4f46e5',
    themes: {
      dark: {
        accentPrimary: '#a78bfa',
        accentSecondary: '#6366f1',
        accentGradient: 'linear-gradient(135deg, #8b5cf6 0%, #4f46e5 100%)',
        accentGlow: 'rgba(139, 92, 246, 0.3)',
        accentText: '#ffffff',
        borderActive: '#a78bfa',
        tintBgApp: '#100e1a',
        tintBgSurface: '#191628',
        tintBgElevated: '#231f38',
      },
      light: {
        accentPrimary: '#6d28d9',
        accentSecondary: '#4338ca',
        accentGradient: 'linear-gradient(135deg, #7c3aed 0%, #4338ca 100%)',
        accentGlow: 'rgba(124, 58, 237, 0.2)',
        accentText: '#ffffff',
        borderActive: '#6d28d9',
        tintBgApp: '#f3f1fa',
        tintBgSurface: '#fbfaff',
        tintBgElevated: '#ebe7f7',
      },
      australian: {
        accentPrimary: '#c4b5fd',
        accentSecondary: '#7c3aed',
        accentGradient: 'linear-gradient(135deg, #a78bfa 0%, #6d28d9 100%)',
        accentGlow: 'rgba(167, 139, 250, 0.28)',
        accentText: '#152218',
        borderActive: '#c4b5fd',
        tintBgApp: '#171f1d',
        tintBgSurface: '#212c2a',
        tintBgElevated: '#2c3b38',
      },
    },
  },
  {
    id: 'ember',
    label: 'Volcanic Ember',
    swatchPrimary: '#f97316',
    swatchSecondary: '#dc2626',
    themes: {
      dark: {
        accentPrimary: '#fb923c',
        accentSecondary: '#ea580c',
        accentGradient: 'linear-gradient(135deg, #f97316 0%, #dc2626 100%)',
        accentGlow: 'rgba(249, 115, 22, 0.28)',
        accentText: '#0f172a',
        borderActive: '#fb923c',
        tintBgApp: '#160f0b',
        tintBgSurface: '#221712',
        tintBgElevated: '#2f2018',
      },
      light: {
        accentPrimary: '#c2410c',
        accentSecondary: '#b91c1c',
        accentGradient: 'linear-gradient(135deg, #ea580c 0%, #b91c1c 100%)',
        accentGlow: 'rgba(234, 88, 12, 0.2)',
        accentText: '#ffffff',
        borderActive: '#c2410c',
        tintBgApp: '#f9f3ee',
        tintBgSurface: '#fffaf6',
        tintBgElevated: '#f3e8df',
      },
      australian: {
        accentPrimary: '#fb923c',
        accentSecondary: '#ea580c',
        accentGradient: 'linear-gradient(135deg, #f97316 0%, #dc2626 100%)',
        accentGlow: 'rgba(249, 115, 22, 0.26)',
        accentText: '#152218',
        borderActive: '#fb923c',
        tintBgApp: '#1a1f16',
        tintBgSurface: '#262b1f',
        tintBgElevated: '#333829',
      },
    },
  },
  {
    id: 'ice_quartz',
    label: 'Ice Quartz',
    swatchPrimary: '#38bdf8',
    swatchSecondary: '#818cf8',
    themes: {
      dark: {
        accentPrimary: '#7dd3fc',
        accentSecondary: '#60a5fa',
        accentGradient: 'linear-gradient(135deg, #38bdf8 0%, #818cf8 100%)',
        accentGlow: 'rgba(56, 189, 248, 0.28)',
        accentText: '#0f172a',
        borderActive: '#7dd3fc',
        tintBgApp: '#0b121b',
        tintBgSurface: '#131d2b',
        tintBgElevated: '#1b293c',
      },
      light: {
        accentPrimary: '#0369a1',
        accentSecondary: '#4f46e5',
        accentGradient: 'linear-gradient(135deg, #0284c7 0%, #4f46e5 100%)',
        accentGlow: 'rgba(2, 132, 199, 0.2)',
        accentText: '#ffffff',
        borderActive: '#0369a1',
        tintBgApp: '#f0f5fb',
        tintBgSurface: '#f9fcff',
        tintBgElevated: '#e4eef8',
      },
      australian: {
        accentPrimary: '#7dd3fc',
        accentSecondary: '#38bdf8',
        accentGradient: 'linear-gradient(135deg, #38bdf8 0%, #818cf8 100%)',
        accentGlow: 'rgba(56, 189, 248, 0.25)',
        accentText: '#152218',
        borderActive: '#7dd3fc',
        tintBgApp: '#12211d',
        tintBgSurface: '#1a302b',
        tintBgElevated: '#233f39',
      },
    },
  },
];

const PRESET_BY_ID = new Map<EventAccentPresetId, EventAccentPreset>(
  EVENT_ACCENT_PRESETS.map((preset) => [preset.id, preset])
);

export function getEventAccentPresetId(
  themeOverrides: Record<string, string> | null | undefined
): EventAccentPresetId {
  const raw = themeOverrides?.accentPreset;
  if (typeof raw === 'string' && PRESET_BY_ID.has(raw as EventAccentPresetId)) {
    return raw as EventAccentPresetId;
  }
  return 'default';
}

export function isEventSurfaceTintEnabled(
  themeOverrides: Record<string, string> | null | undefined
): boolean {
  return themeOverrides?.surfaceTint === 'true';
}

export function buildThemeOverridesUpdate(
  current: Record<string, string> | null | undefined,
  presetId: EventAccentPresetId,
  surfaceTint: boolean
): Record<string, string> | null {
  const next: Record<string, string> = { ...(current ?? {}) };

  if (presetId === 'default') {
    delete next.accentPreset;
    delete next.surfaceTint;
  } else {
    next.accentPreset = presetId;
    if (surfaceTint) {
      next.surfaceTint = 'true';
    } else {
      delete next.surfaceTint;
    }
  }

  return Object.keys(next).length > 0 ? next : null;
}

export function resolveEventThemeVariables(
  themeOverrides: Record<string, string> | null | undefined,
  baseTheme: ThemeMode
): Record<string, string> {
  const presetId = getEventAccentPresetId(themeOverrides);
  const preset = PRESET_BY_ID.get(presetId);
  if (!preset || !preset.themes) {
    return {};
  }

  const tokens = preset.themes[baseTheme];
  const vars: Record<string, string> = {
    '--accent-primary': tokens.accentPrimary,
    '--accent-secondary': tokens.accentSecondary,
    '--accent-gradient': tokens.accentGradient,
    '--accent-glow': tokens.accentGlow,
    '--accent-text': tokens.accentText,
    '--border-active': tokens.borderActive,
  };

  if (isEventSurfaceTintEnabled(themeOverrides)) {
    vars['--bg-app'] = tokens.tintBgApp;
    vars['--bg-surface'] = tokens.tintBgSurface;
    vars['--bg-surface-elevated'] = tokens.tintBgElevated;
  }

  return vars;
}

export function normalizeHexColor(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  const shortMatch = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(trimmed);
  if (shortMatch) {
    return `#${shortMatch[1]}${shortMatch[1]}${shortMatch[2]}${shortMatch[2]}${shortMatch[3]}${shortMatch[3]}`;
  }
  return null;
}

export function getEventCanvasBackground(
  themeOverrides: Record<string, string> | null | undefined
): string | null {
  return normalizeHexColor(themeOverrides?.canvasBackground);
}

export function buildCanvasBackgroundThemeUpdate(
  current: Record<string, string> | null | undefined,
  color: string | null
): Record<string, string> | null {
  const next: Record<string, string> = { ...(current ?? {}) };
  const normalized = normalizeHexColor(color);
  if (normalized) {
    next.canvasBackground = normalized;
  } else {
    delete next.canvasBackground;
  }
  return Object.keys(next).length > 0 ? next : null;
}

export function resolveCanvasBackdropColor(params: {
  boardCanvasBackgroundColor?: string | null;
  themeOverrides?: Record<string, string> | null;
  isCensored?: boolean;
}): string | null {
  const eventDefault = getEventCanvasBackground(params.themeOverrides);
  if (params.isCensored) {
    return eventDefault;
  }
  return normalizeHexColor(params.boardCanvasBackgroundColor) ?? eventDefault;
}

export function applyEventThemeToRoot(
  vars: Record<string, string>,
  root?: HTMLElement | null
): void {
  const target =
    root !== undefined
      ? root
      : typeof document !== 'undefined'
        ? document.documentElement
        : null;
  if (!target) return;

  for (const key of EVENT_THEME_CSS_KEYS) {
    const val = vars[key];
    if (val) {
      target.style.setProperty(key, val);
    } else {
      target.style.removeProperty(key);
    }
  }
}
