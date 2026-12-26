export type ThemeMode = 'dark' | 'light' | 'australian';

export type AppRoute =
  | 'home'
  | 'site-admin'
  | 'board'
  | 'overview'
  | 'admin'
  | 'teams'
  | 'users'
  | 'setup'
  | 'sandbox';

export const EVENT_ROUTES: readonly AppRoute[] = [
  'board',
  'overview',
  'admin',
  'teams',
  'users',
  'setup',
];

export function isEventRoute(route: AppRoute): boolean {
  return EVENT_ROUTES.includes(route);
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  message: string;
  duration?: number;
}
