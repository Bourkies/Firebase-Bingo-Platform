import { resolveActiveEventMember } from '../domain/authSession';
import { useAuthStore } from '../stores/authStore';
import { useEventStore } from '../stores/eventStore';
import { useUIStore } from '../stores/uiStore';
import type { EventMember } from '../types/user';

export function useActiveEventMember(): EventMember | null {
  const currentRoute = useUIStore((s) => s.currentRoute);
  const pendingBareRoute = useUIStore((s) => s.pendingBareRoute);
  const eventId = useEventStore((s) => s.eventId);
  const userProfile = useAuthStore((s) => s.userProfile);
  const userMemberships = useAuthStore((s) => s.userMemberships);

  return resolveActiveEventMember({
    currentRoute,
    pendingBareRoute,
    eventId,
    userProfile,
    userMemberships,
  });
}
