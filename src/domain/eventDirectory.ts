import type { EventMember, EventMeta, EventStatus } from '../types';

export function slugifyEventId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

export function isEventBoardProtected(params: {
  status?: EventStatus | null;
  setupModeEnabled?: boolean;
  censorTilesBeforeEvent?: boolean;
}): boolean {
  return (
    params.status === 'draft' ||
    Boolean(params.setupModeEnabled) ||
    Boolean(params.censorTilesBeforeEvent)
  );
}

export function resolveEventPreviewImage(params: {
  coverImageUrl?: string | null;
  censoredBoardImageUrl?: string | null;
  boardImageUrl?: string | null;
  status?: EventStatus | null;
  setupModeEnabled?: boolean;
  censorTilesBeforeEvent?: boolean;
}): string | null {
  const cover = params.coverImageUrl?.trim() || null;
  if (cover) return cover;

  if (params.status === 'draft' || params.setupModeEnabled) {
    return null;
  }

  if (params.censorTilesBeforeEvent) {
    return params.censoredBoardImageUrl?.trim() || null;
  }

  return params.boardImageUrl?.trim() || null;
}

export function isMemberEventAdmin(
  member?: Pick<EventMember, 'role'> | null
): boolean {
  return member?.role === 'event_admin';
}

export function isMemberEventStaff(
  member?: Pick<EventMember, 'role'> | null
): boolean {
  return member?.role === 'event_admin' || member?.role === 'event_mod';
}

export function canViewEventOnHome(
  event: Pick<EventMeta, 'status' | 'setupModeEnabled' | 'isHiddenFromHome'>,
  member?: Pick<EventMember, 'role'> | null
): boolean {
  if (isMemberEventStaff(member)) {
    return true;
  }
  if (event.status === 'draft') {
    return false;
  }
  if (event.setupModeEnabled) {
    return false;
  }
  if (event.status === 'archived' && event.isHiddenFromHome) {
    return false;
  }
  return true;
}

export function canAccessEventDirectly(
  event: Pick<EventMeta, 'status' | 'isHiddenFromHome'> | null | undefined,
  member?: Pick<EventMember, 'role'> | null
): { allowed: boolean; reason: 'draft' | 'hidden_archived' | null } {
  if (!event) {
    return { allowed: true, reason: null };
  }
  if (isMemberEventStaff(member)) {
    return { allowed: true, reason: null };
  }
  if (event.status === 'draft') {
    return { allowed: false, reason: 'draft' };
  }
  if (event.status === 'archived' && event.isHiddenFromHome) {
    return { allowed: false, reason: 'hidden_archived' };
  }
  return { allowed: true, reason: null };
}

export interface PartitionedHomeEvents {
  featuredEvent: EventMeta | null;
  activeEvents: EventMeta[];
  staffOnlyEvents: EventMeta[];
  archivedEvents: EventMeta[];
  visibleEvents: EventMeta[];
}

export function partitionHomeEvents(
  events: EventMeta[],
  membershipsByEventId: Record<string, EventMember | undefined>,
  featuredEventId: string | null | undefined
): PartitionedHomeEvents {
  const sorted = [...events].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const visibleEvents = sorted.filter((ev) =>
    canViewEventOnHome(ev, membershipsByEventId[ev.id])
  );

  const isPubliclyActive = (ev: EventMeta) =>
    ev.status === 'active' && !ev.setupModeEnabled;

  const pinned = featuredEventId
    ? visibleEvents.find((ev) => ev.id === featuredEventId && isPubliclyActive(ev)) ?? null
    : null;
  const featuredEvent = pinned ?? visibleEvents.find(isPubliclyActive) ?? null;

  const activeEvents = visibleEvents.filter(
    (ev) => isPubliclyActive(ev) && ev.id !== featuredEvent?.id
  );

  const staffOnlyEvents = visibleEvents.filter(
    (ev) =>
      ev.status === 'draft' ||
      Boolean(ev.setupModeEnabled) ||
      (ev.status === 'archived' && Boolean(ev.isHiddenFromHome))
  );

  const archivedEvents = visibleEvents.filter(
    (ev) => ev.status === 'archived' && !ev.isHiddenFromHome
  );

  return {
    featuredEvent,
    activeEvents,
    staffOnlyEvents,
    archivedEvents,
    visibleEvents,
  };
}
