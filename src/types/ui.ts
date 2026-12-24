export type ThemeMode = 'dark' | 'light' | 'australian';

export type AppRoute =
  | 'board'
  | 'overview'
  | 'admin'
  | 'teams'
  | 'users'
  | 'setup'
  | 'sandbox';

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  message: string;
  duration?: number;
}
