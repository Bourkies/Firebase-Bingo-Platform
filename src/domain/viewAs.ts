import type { EventStatus } from '../types';
import type { AppRoute, ToastMessage } from '../types/ui';

export type ViewAsRole = 'spectator' | 'player' | 'captain' | 'event_mod';
export type ViewAsEventState = 'current' | 'simulate_live' | 'simulate_censored';

export interface ViewAsSelection {
  role: ViewAsRole;
  teamId: string | null;
  eventState: ViewAsEventState;
}

export interface ViewAsSession extends ViewAsSelection {
  eventId: string;
  returnRoute: AppRoute | null;
}

export const VIEW_AS_ROLE_OPTIONS: ReadonlyArray<{ value: ViewAsRole; label: string }> = [
  { value: 'spectator', label: 'Spectator (Logged Out)' },
  { value: 'player', label: 'Player' },
  { value: 'captain', label: 'Captain' },
  { value: 'event_mod', label: 'Event Mod' },
];

export const VIEW_AS_EVENT_STATE_OPTIONS: ReadonlyArray<{
  value: ViewAsEventState;
  label: string;
}> = [
  { value: 'current', label: 'Current Event Settings' },
  { value: 'simulate_live', label: 'Simulate Live (Active & Uncensored)' },
  { value: 'simulate_censored', label: 'Simulate Censored (Active & Censored)' },
];

export const VIEW_AS_COMPACT_EVENT_STATE_OPTIONS: ReadonlyArray<{
  value: ViewAsEventState;
  label: string;
}> = [
  { value: 'current', label: 'Current Settings' },
  { value: 'simulate_live', label: 'Simulate Live' },
  { value: 'simulate_censored', label: 'Simulate Censored' },
];

export const PREVIEW_READ_ONLY_TOAST: Omit<ToastMessage, 'id'> = {
  type: 'info',
  title: 'Preview Mode',
  message: 'No changes were saved while in View As preview mode.',
};

export function resolveDefaultViewAsEventState(params: {
  eventStatus?: EventStatus | null;
  setupModeEnabled?: boolean;
}): ViewAsEventState {
  return params.eventStatus === 'draft' || Boolean(params.setupModeEnabled)
    ? 'simulate_live'
    : 'current';
}

export function normalizeViewAsSelection(
  selection: ViewAsSelection,
  availableTeamIds?: string[]
): ViewAsSelection {
  if (selection.role === 'spectator') {
    return { ...selection, teamId: null };
  }

  let teamId = selection.teamId;
  const hasTeamList = Boolean(availableTeamIds && availableTeamIds.length > 0);
  if (teamId !== null && hasTeamList && !availableTeamIds!.includes(teamId)) {
    teamId = null;
  }

  if (selection.role === 'captain' && teamId === null && hasTeamList) {
    teamId = availableTeamIds![0];
  }

  return { ...selection, teamId };
}

export function resolveDefaultViewAsSelection(params: {
  eventStatus?: EventStatus | null;
  setupModeEnabled?: boolean;
  availableTeamIds: string[];
  preferredTeamId?: string | null;
  role?: ViewAsRole;
}): ViewAsSelection {
  const role: ViewAsRole = params.role ?? 'player';
  const eventState = resolveDefaultViewAsEventState({
    eventStatus: params.eventStatus,
    setupModeEnabled: params.setupModeEnabled,
  });

  const preferred = params.preferredTeamId ?? null;
  const initialTeamId =
    preferred && params.availableTeamIds.includes(preferred)
      ? preferred
      : (params.availableTeamIds[0] ?? null);

  return normalizeViewAsSelection(
    {
      role,
      teamId: initialTeamId,
      eventState,
    },
    params.availableTeamIds
  );
}

export function createViewAsSession(params: {
  eventId: string;
  returnRoute: AppRoute | null;
  selection: ViewAsSelection;
  availableTeamIds?: string[];
}): ViewAsSession {
  const normalized = normalizeViewAsSelection(
    params.selection,
    params.availableTeamIds
  );
  return {
    eventId: params.eventId,
    returnRoute: params.returnRoute,
    ...normalized,
  };
}

export function applyViewAsUpdate(
  session: ViewAsSession | null,
  partial: Partial<ViewAsSelection>,
  availableTeamIds?: string[]
): ViewAsSession | null {
  if (!session) return null;
  const merged: ViewAsSession = {
    ...session,
    ...partial,
  };
  const normalized = normalizeViewAsSelection(merged, availableTeamIds);
  return {
    ...merged,
    ...normalized,
  };
}

export function resolveViewAsExitRoute(
  session: Pick<ViewAsSession, 'returnRoute'> | null | undefined,
  currentRoute: AppRoute
): AppRoute | null {
  const returnRoute = session?.returnRoute ?? null;
  return returnRoute && returnRoute !== currentRoute ? returnRoute : null;
}

export type ViewAsLifecycleAction =
  | { kind: 'none' }
  | { kind: 'clear' }
  | { kind: 'redirect'; route: AppRoute };

export function resolveViewAsLifecycleAction(params: {
  viewAs: ViewAsSession | null;
  inEventView: boolean;
  activeEventId: string;
  isEventLoaded: boolean;
  canUsePreview: boolean;
  isPreviewActive: boolean;
  currentRoute: AppRoute;
  nav: {
    designer: boolean;
    users: boolean;
    reviewQueue: boolean;
    teams: boolean;
  };
}): ViewAsLifecycleAction {
  if (!params.viewAs) return { kind: 'none' };

  if (
    !params.inEventView ||
    params.viewAs.eventId !== params.activeEventId ||
    (params.isEventLoaded && !params.canUsePreview)
  ) {
    return { kind: 'clear' };
  }

  if (!params.isPreviewActive) return { kind: 'none' };

  const isInaccessibleRoute =
    (params.currentRoute === 'setup' && !params.nav.designer) ||
    (params.currentRoute === 'users' && !params.nav.users) ||
    (params.currentRoute === 'admin' && !params.nav.reviewQueue) ||
    (params.currentRoute === 'teams' && !params.nav.teams);

  return isInaccessibleRoute ? { kind: 'redirect', route: 'board' } : { kind: 'none' };
}

export function createPreviewWriteGuard(params: {
  isReadOnly: boolean;
  onBlocked: (toast: Omit<ToastMessage, 'id'>) => void;
}): () => boolean {
  return () => {
    if (!params.isReadOnly) return false;
    params.onBlocked(PREVIEW_READ_ONLY_TOAST);
    return true;
  };
}
