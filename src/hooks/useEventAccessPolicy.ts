import { useMemo } from 'react';
import { useAuthStore } from '../stores/authStore';
import { useEventStore } from '../stores/eventStore';
import { useConnectionStore } from '../stores/connectionStore';
import {
  resolveEventAccessPolicy,
  type EventAccessPolicy,
} from '../domain/accessPolicy';

export function useEventAccessPolicy(): EventAccessPolicy {
  const userProfile = useAuthStore((s) => s.userProfile);
  const eventMember = useAuthStore((s) => s.eventMember);
  const privilegedViewMode = useAuthStore((s) => s.privilegedViewMode);

  const eventId = useEventStore((s) => s.eventId);
  const events = useEventStore((s) => s.events);
  const config = useEventStore((s) => s.config);

  const isOnline = useConnectionStore((s) => s.isOnline);
  const isDbConnected = useConnectionStore((s) => s.isDbConnected);

  const eventStatus = events.find((e) => e.id === eventId)?.status ?? null;

  return useMemo(
    () =>
      resolveEventAccessPolicy({
        userProfile,
        eventMember,
        privilegedViewMode,
        config,
        eventStatus,
        isOnline,
        isDbConnected,
      }),
    [
      userProfile,
      eventMember,
      privilegedViewMode,
      config.boardVisibility,
      config.adminPrivateViewPolicy,
      config.setupModeEnabled,
      config.censorTilesBeforeEvent,
      config.enableOverviewPage,
      eventStatus,
      isOnline,
      isDbConnected,
    ]
  );
}
