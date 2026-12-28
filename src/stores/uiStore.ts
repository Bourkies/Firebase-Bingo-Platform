import { create } from 'zustand';
import {
  applyViewAsUpdate,
  normalizeViewAsSelection,
  type ViewAsSelection,
  type ViewAsSession,
} from '@/domain/viewAs';
import type { EventAppRoute } from '@/domain/navigation';
import type { ThemeMode, AppRoute, ToastMessage } from '@/types/ui';
import {
  createLogger,
  isDebugLoggingEnabled,
  setDebugLoggingEnabled,
} from '@/utils/logger';

const log = createLogger('UI');

interface UIState {
  theme: ThemeMode;
  preferLowResBoardImages: boolean;
  debugConsoleLogs: boolean;
  currentRoute: AppRoute;
  pendingBareRoute: EventAppRoute | null;
  pendingRecapEventId: string | null;
  viewAs: ViewAsSession | null;
  isLoading: boolean;
  toasts: ToastMessage[];

  // Actions
  setTheme: (theme: ThemeMode) => void;
  setPreferLowResBoardImages: (prefer: boolean) => void;
  setDebugConsoleLogs: (enabled: boolean) => void;
  setCurrentRoute: (route: AppRoute) => void;
  setPendingBareRoute: (route: EventAppRoute | null) => void;
  setPendingRecapEventId: (eventId: string | null) => void;
  startViewAs: (session: ViewAsSession, availableTeamIds?: string[]) => void;
  updateViewAs: (partial: Partial<ViewAsSelection>, availableTeamIds?: string[]) => void;
  clearViewAs: () => void;
  setLoading: (loading: boolean) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => string;
  removeToast: (id: string) => void;
  clearToasts: () => void;
}

const STORAGE_THEME_KEY = 'rs_bingo_theme';
const STORAGE_LOW_RES_KEY = 'rs_bingo_low_res_boards';

const getInitialPreferLowRes = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(STORAGE_LOW_RES_KEY) === 'true';
  } catch {
    return false;
  }
};

const getInitialTheme = (): ThemeMode => {
  if (typeof window === 'undefined') return 'dark';
  const saved = localStorage.getItem(STORAGE_THEME_KEY) as ThemeMode | null;
  if (saved && ['dark', 'light', 'australian'].includes(saved)) {
    return saved;
  }
  return 'dark';
};

const applyThemeToDOM = (theme: ThemeMode) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', theme);
  }
};

export const useUIStore = create<UIState>((set, get) => {
  // Initialize theme on store creation
  const initialTheme = getInitialTheme();
  applyThemeToDOM(initialTheme);

  return {
    theme: initialTheme,
    preferLowResBoardImages: getInitialPreferLowRes(),
    debugConsoleLogs: isDebugLoggingEnabled(),
    currentRoute: 'home',
    pendingBareRoute: null,
    pendingRecapEventId: null,
    viewAs: null,
    isLoading: false,
    toasts: [],

    setTheme: (theme) => {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
      applyThemeToDOM(theme);
      set({ theme });
    },

    setPreferLowResBoardImages: (preferLowResBoardImages) => {
      try {
        localStorage.setItem(STORAGE_LOW_RES_KEY, String(preferLowResBoardImages));
      } catch {
        // Ignore storage quota or private browsing errors
      }
      set({ preferLowResBoardImages });
    },

    setDebugConsoleLogs: (enabled) => {
      setDebugLoggingEnabled(enabled);
      set({ debugConsoleLogs: enabled });
      if (enabled) {
        log.debug('Debug console logging enabled via profile menu.');
      }
    },

    setCurrentRoute: (currentRoute) => set({ currentRoute }),

    setPendingBareRoute: (pendingBareRoute) => set({ pendingBareRoute }),

    setPendingRecapEventId: (pendingRecapEventId) => set({ pendingRecapEventId }),

    startViewAs: (session, availableTeamIds) =>
      set({
        viewAs: {
          ...session,
          ...normalizeViewAsSelection(session, availableTeamIds),
        },
      }),

    updateViewAs: (partial, availableTeamIds) =>
      set((state) => {
        const next = applyViewAsUpdate(state.viewAs, partial, availableTeamIds);
        return next === state.viewAs ? state : { viewAs: next };
      }),

    clearViewAs: () => set({ viewAs: null }),

    setLoading: (isLoading) => set({ isLoading }),

    addToast: (toast) => {
      const summary = toast.message ? `${toast.title}: ${toast.message}` : toast.title;
      if (toast.type === 'error') {
        log.error(summary);
      } else if (toast.type === 'warning') {
        log.warn(summary);
      }

      const id = 'toast_' + Math.random().toString(36).substring(2, 9);
      const newToast: ToastMessage = { ...toast, id };

      set((state) => ({ toasts: [...state.toasts, newToast] }));

      const duration = toast.duration ?? 4000;
      if (duration > 0) {
        setTimeout(() => {
          get().removeToast(id);
        }, duration);
      }

      return id;
    },

    removeToast: (id) => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    },

    clearToasts: () => set({ toasts: [] }),
  };
});
