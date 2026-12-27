import { useMemo } from 'react';
import { useAuthStore } from '../stores/authStore';
import { useEventStore } from '../stores/eventStore';
import { useConnectionStore } from '../stores/connectionStore';
import { useUIStore } from '../stores/uiStore';
import { useActiveEventMember } from './useActiveEventMember';
import {
  resolveEventAccessPolicy,
  type EventAccessPolicy,
} from '../domain/accessPolicy';

export function useEventAccessPolicy(): EventAccessPolicy {
  const userProfile = useAuthStore((s) => s.userProfile);
  const userMemberships = useAuthStore((s) => s.userMemberships);
  const privilegedViewMode = useAuthStore((s) => s.privilegedViewMode);
  const activeEventMember = useActiveEventMember();

  const eventId = useEventStore((s) => s.eventId);
  const events = useEventStore((s) => s.events);
  const config = useEventStore((s) => s.config);

  const viewAs = useUIStore((s) => s.viewAs);

  const isOnline = useConnectionStore((s) => s.isOnline);
  const isDbConnected = useConnectionStore((s) => s.isDbConnected);

  const eventMeta = events.find((e) => e.id === eventId) ?? null;
  const activeViewAs = viewAs && viewAs.eventId === eventId ? viewAs : null;

  return useMemo(
    () =>
      resolveEventAccessPolicy({
        userProfile,
        eventMember: activeEventMember,
        userMemberships,
        privilegedViewMode,
        viewAs: activeViewAs,
        config,
        eventMeta,
        isOnline,
        isDbConnected,
      }),
    [
      userProfile,
      activeEventMember,
      userMemberships,
      privilegedViewMode,
      activeViewAs,
      config.boardVisibility,
      config.adminPrivateViewPolicy,
      config.setupModeEnabled,
      config.censorTilesBeforeEvent,
      config.showRulesWhenCensored,
      config.recapUrl,
      config.recapVisibility,
      config.visibilityConfig,
      config.enableOverviewPage,
      config.scoreboardVisibility,
      config.captainOnlySubmissions,
      eventMeta,
      isOnline,
      isDbConnected,
    ]
  );
}
