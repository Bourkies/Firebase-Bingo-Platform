import { useMemo } from 'react';
import {
  resolveEventSubscriptionScope,
  type EventSubscriptionScope,
} from '../domain/eventSession';
import { useAuthStore } from '../stores/authStore';
import { useEventStore } from '../stores/eventStore';
import { useActiveEventMember } from './useActiveEventMember';

export function useEventSubscriptionScope(): EventSubscriptionScope {
  const userProfile = useAuthStore((s) => s.userProfile);
  const isAuthInitialized = useAuthStore((s) => s.isInitialized);
  const isMembershipsSettled = useAuthStore((s) => s.isMembershipsSettled);
  const activeEventMember = useActiveEventMember();

  const eventId = useEventStore((s) => s.eventId);
  const events = useEventStore((s) => s.events);
  const config = useEventStore((s) => s.config);
  const isConfigLoaded = useEventStore((s) => s.isConfigLoaded);
  const isEventLoaded = useEventStore((s) => s.isLoaded);

  const isMembershipsReady =
    isAuthInitialized && (userProfile === null || isMembershipsSettled);
  const eventMeta = events.find((e) => e.id === eventId) ?? null;

  return useMemo(
    () =>
      resolveEventSubscriptionScope({
        userProfile,
        activeEventMember,
        eventMeta,
        config,
        isConfigLoaded,
        isEventLoaded,
        isMembershipsReady,
      }),
    [
      userProfile,
      activeEventMember,
      eventMeta,
      config.boardVisibility,
      config.setupModeEnabled,
      config.censorTilesBeforeEvent,
      config.enableOverviewPage,
      config.scoreboardVisibility,
      isConfigLoaded,
      isEventLoaded,
      isMembershipsReady,
    ]
  );
}
