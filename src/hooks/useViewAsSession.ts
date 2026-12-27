import { useCallback, useMemo } from 'react';
import {
  createViewAsSession,
  resolveDefaultViewAsSelection,
  resolveViewAsExitRoute,
  type ViewAsRole,
  type ViewAsSelection,
} from '@/domain/viewAs';
import { useEventAccessPolicy } from '@/hooks/useEventAccessPolicy';
import { useEventStore } from '@/stores/eventStore';
import { useTeamStore } from '@/stores/teamStore';
import { useUIStore } from '@/stores/uiStore';
import { navigate } from '@/stores/navigation';
import type { AppRoute } from '@/types/ui';

export function useViewAsSession() {
  const policy = useEventAccessPolicy();
  const currentRoute = useUIStore((s) => s.currentRoute);
  const viewAs = useUIStore((s) => s.viewAs);
  const startViewAs = useUIStore((s) => s.startViewAs);
  const updateViewAs = useUIStore((s) => s.updateViewAs);
  const clearViewAs = useUIStore((s) => s.clearViewAs);

  const eventId = useEventStore((s) => s.eventId);
  const events = useEventStore((s) => s.events);
  const config = useEventStore((s) => s.config);
  const teams = useTeamStore((s) => s.teams);

  const teamList = useMemo(() => Object.values(teams), [teams]);
  const teamIds = useMemo(() => teamList.map((t) => t.id), [teamList]);
  const eventMeta = useMemo(
    () => events.find((ev) => ev.id === eventId) ?? null,
    [events, eventId]
  );

  const getDefaultSelection = useCallback(
    (overrides?: {
      role?: ViewAsRole;
      preferredTeamId?: string | null;
      setupModeEnabled?: boolean;
    }): ViewAsSelection =>
      resolveDefaultViewAsSelection({
        eventStatus: eventMeta?.status ?? null,
        setupModeEnabled: overrides?.setupModeEnabled ?? config.setupModeEnabled,
        availableTeamIds: teamIds,
        preferredTeamId: overrides?.preferredTeamId ?? null,
        role: overrides?.role,
      }),
    [eventMeta?.status, config.setupModeEnabled, teamIds]
  );

  const start = useCallback(
    (
      selection?: Partial<ViewAsSelection>,
      options?: {
        returnRoute?: AppRoute;
        navigateTo?: AppRoute;
        setupModeEnabled?: boolean;
      }
    ) => {
      const defaults = getDefaultSelection({
        role: selection?.role,
        preferredTeamId: selection?.teamId ?? null,
        setupModeEnabled: options?.setupModeEnabled,
      });
      const session = createViewAsSession({
        eventId,
        returnRoute: options?.returnRoute ?? currentRoute,
        selection: {
          role: selection?.role ?? defaults.role,
          teamId: selection?.teamId !== undefined ? selection.teamId : defaults.teamId,
          eventState: selection?.eventState ?? defaults.eventState,
        },
        availableTeamIds: teamIds,
      });
      startViewAs(session, teamIds);
      if (options?.navigateTo) {
        navigate(options.navigateTo);
      }
    },
    [getDefaultSelection, eventId, currentRoute, teamIds, startViewAs]
  );

  const update = useCallback(
    (partial: Partial<ViewAsSelection>) => {
      updateViewAs(partial, teamIds);
    },
    [updateViewAs, teamIds]
  );

  const exit = useCallback(() => {
    const returnRoute = resolveViewAsExitRoute(viewAs, currentRoute);
    clearViewAs();
    if (returnRoute) {
      navigate(returnRoute);
    }
  }, [viewAs, currentRoute, clearViewAs]);

  return {
    canUse: policy.preview.canUse,
    isActive: policy.preview.isActive,
    currentRoute,
    viewAs,
    teamList,
    teamIds,
    getDefaultSelection,
    start,
    update,
    exit,
  };
}
