import { create } from 'zustand';
import { isEventRoute, type ThemeMode, type AppRoute, type ToastMessage } from '@/types/ui';

interface UIState {
  theme: ThemeMode;
  currentRoute: AppRoute;
  isLoading: boolean;
  toasts: ToastMessage[];
  
  // Actions
  setTheme: (theme: ThemeMode) => void;
  setCurrentRoute: (route: AppRoute, eventId?: string) => void;
  setLoading: (loading: boolean) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => string;
  removeToast: (id: string) => void;
  clearToasts: () => void;
}

const STORAGE_THEME_KEY = 'rs_bingo_theme';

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
    currentRoute: 'home',
    isLoading: false,
    toasts: [],

    setTheme: (theme) => {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
      applyThemeToDOM(theme);
      set({ theme });
    },

    setCurrentRoute: (currentRoute, eventId) => {
      set({ currentRoute });
      if (typeof window !== 'undefined') {
        if (currentRoute === 'home') {
          if (window.location.hash) {
            window.history.replaceState(
              null,
              '',
              `${window.location.pathname}${window.location.search}`
            );
          }
        } else if (currentRoute === 'site-admin' || currentRoute === 'sandbox') {
          window.location.hash = currentRoute;
        } else if (isEventRoute(currentRoute) && eventId) {
          window.location.hash = `event/${eventId}/${currentRoute}`;
        }
      }
    },

    setLoading: (isLoading) => set({ isLoading }),

    addToast: (toast) => {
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
