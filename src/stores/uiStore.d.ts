import type { ThemeMode, AppRoute, ToastMessage } from '@/types/ui';
interface UIState {
    theme: ThemeMode;
    currentRoute: AppRoute;
    isLoading: boolean;
    toasts: ToastMessage[];
    setTheme: (theme: ThemeMode) => void;
    setCurrentRoute: (route: AppRoute) => void;
    setLoading: (loading: boolean) => void;
    addToast: (toast: Omit<ToastMessage, 'id'>) => string;
    removeToast: (id: string) => void;
    clearToasts: () => void;
}
export declare const useUIStore: import("zustand").UseBoundStore<import("zustand").StoreApi<UIState>>;
export {};
