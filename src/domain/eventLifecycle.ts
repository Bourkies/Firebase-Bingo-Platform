import {
  extractDiscordId,
  isValidDiscordSnowflake,
  makeUserUid,
  type AppRegistryConfig,
  type EventConfig,
  type EventMember,
  type EventMeta,
  type EventPrivateConfig,
  type EventRole,
  type EventStatus,
  type PackedTilesDoc,
  type UserProfile,
} from '../types';
import {
  buildFallbackUserForEventMember,
  buildPreJoinUserStub,
  extractEventIdentityConfig,
  resolveMemberSnapshot,
} from './roster';
import { DEFAULT_NEW_EVENT_EVIDENCE_POLICY } from './evidenceLinks';

// ============================================================================
// Pure Event Directory, Defaults & Spoiler-Safe Projection Helpers
// ============================================================================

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

export function resolveBoardBackgroundImageUrl(params: {
  config: Pick<EventConfig, 'boardImageUrl' | 'censoredBoardImageUrl'>;
  privateBoardImageUrl?: string | null;
  isCensored: boolean;
  canUsePrivateBoardImage: boolean;
}): string | null {
  if (params.isCensored) {
    return params.config.censoredBoardImageUrl?.trim() || null;
  }
  if (params.canUsePrivateBoardImage) {
    return (
      params.privateBoardImageUrl?.trim() ||
      params.config.boardImageUrl?.trim() ||
      null
    );
  }
  return params.config.boardImageUrl?.trim() || null;
}

export function resolveBoardLowResImageUrl(params: {
  config: Pick<EventConfig, 'boardImageLowResUrl'>;
  privateBoardImageLowResUrl?: string | null;
  isCensored: boolean;
  canUsePrivateBoardImage: boolean;
}): string | null {
  if (params.isCensored) {
    return null;
  }
  if (params.canUsePrivateBoardImage) {
    return (
      params.privateBoardImageLowResUrl?.trim() ||
      params.config.boardImageLowResUrl?.trim() ||
      null
    );
  }
  return params.config.boardImageLowResUrl?.trim() || null;
}

export function isEventRulesProtected(params: {
  status: EventStatus;
  setupModeEnabled?: boolean;
  censorTilesBeforeEvent?: boolean;
  showRulesWhenCensored?: boolean;
}): boolean {
  return (
    params.status === 'draft' ||
    Boolean(params.setupModeEnabled) ||
    (Boolean(params.censorTilesBeforeEvent) && !params.showRulesWhenCensored)
  );
}

export function resolveEventRulesUrl(params: {
  config: Pick<EventConfig, 'rulesUrl'>;
  privateRulesUrl?: string | null;
  isRulesProtected: boolean;
  canUsePrivateRules: boolean;
}): string | null {
  if (params.canUsePrivateRules) {
    return params.privateRulesUrl?.trim() || params.config.rulesUrl?.trim() || null;
  }
  if (params.isRulesProtected) {
    return null;
  }
  return params.config.rulesUrl?.trim() || null;
}

export function isEventRecapProtected(params: {
  status: EventStatus;
  setupModeEnabled?: boolean;
  censorTilesBeforeEvent?: boolean;
  recapVisibility?: EventConfig['recapVisibility'];
}): boolean {
  const recapVis = params.recapVisibility ?? 'archived_only';
  if (recapVis === 'staff_only') return true;
  if (recapVis === 'archived_only' && params.status !== 'archived') return true;
  if (params.status === 'draft' || Boolean(params.setupModeEnabled)) return true;
  if (Boolean(params.censorTilesBeforeEvent) && params.status !== 'archived') return true;
  return false;
}

export function resolveEventRecapUrl(params: {
  config: Pick<EventConfig, 'recapUrl'>;
  privateRecapUrl?: string | null;
  isRecapProtected: boolean;
  canUsePrivateRecap: boolean;
}): string | null {
  if (params.canUsePrivateRecap) {
    return params.privateRecapUrl?.trim() || params.config.recapUrl?.trim() || null;
  }
  if (params.isRecapProtected) {
    return null;
  }
  return params.config.recapUrl?.trim() || null;
}

export function buildDefaultEventConfig(
  overrides: Partial<EventConfig> = {}
): EventConfig {
  const now = overrides.updatedAt ?? overrides.createdAt ?? Date.now();
  return {
    id: 'default',
    pageTitle: 'OSRS Clan Bingo 2026',
    boardTitle: 'Clan Championship Board',
    organizationName: 'Community Platform',
    description: null,
    rulesUrl: null,
    rulesLabel: null,
    showRulesWhenCensored: false,
    recapUrl: null,
    recapLabel: null,
    recapVisibility: 'archived_only',
    visibilityConfig: null,
    coverImageUrl: null,
    censoredBoardImageUrl: null,
    boardImageUrl: null,
    boardImageLowResUrl: null,
    virtualWidth: 3000,
    virtualHeight: 2000,
    boardVisibility: 'public',
    setupModeEnabled: false,
    censorTilesBeforeEvent: false,
    scoreOnVerifiedOnly: true,
    unlockOnVerifiedOnly: false,
    enableOverviewPage: true,
    adminPrivateViewPolicy: 'allow_toggle',
    discordGuildId: null,
    displayNamePreference: 'discord',
    wikiApiUrl: 'https://oldschool.runescape.wiki/api.php',
    startTime: null,
    endTime: null,
    showTileNames: true,
    defaultTileLabelMode: null,
    showTilePointsBadge: true,
    tileLabelFontSize: null,
    showScoreboard: true,
    maxPageWidth: 1600,
    welcomeMessage: null,
    evidenceFieldLabel: 'Evidence links:',
    evidenceLinkPolicy: null,
    loadFirstTeamByDefault: false,
    color: '#a0a0a0',
    statusStyles: null,
    themeOverrides: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export interface BoardStorageProjection {
  isProtected: boolean;
  isRulesProtected: boolean;
  isRecapProtected: boolean;
  realBoardImageUrl: string | null;
  realBoardImageLowResUrl: string | null;
  realRulesUrl: string | null;
  realRecapUrl: string | null;
  publicConfig: EventConfig;
  privateConfig: EventPrivateConfig;
  previewImageUrl: string | null;
}

export function projectBoardStorage(params: {
  config: EventConfig;
  status: EventStatus;
  realBoardImageUrl?: string | null;
  realBoardImageLowResUrl?: string | null;
  realRulesUrl?: string | null;
  realRecapUrl?: string | null;
  now?: number;
}): BoardStorageProjection {
  const now = params.now ?? Date.now();
  const realBoardImageUrl =
    (params.realBoardImageUrl !== undefined
      ? params.realBoardImageUrl
      : params.config.boardImageUrl
    )?.trim() || null;

  const rawLowRes =
    (params.realBoardImageLowResUrl !== undefined
      ? params.realBoardImageLowResUrl
      : params.config.boardImageLowResUrl
    )?.trim() || null;
  const realBoardImageLowResUrl =
    !realBoardImageUrl || rawLowRes === realBoardImageUrl ? null : rawLowRes;

  const realRulesUrl =
    (params.realRulesUrl !== undefined
      ? params.realRulesUrl
      : params.config.rulesUrl
    )?.trim() || null;

  const realRecapUrl =
    (params.realRecapUrl !== undefined
      ? params.realRecapUrl
      : params.config.recapUrl
    )?.trim() || null;

  const isProtected = isEventBoardProtected({
    status: params.status,
    setupModeEnabled: params.config.setupModeEnabled,
    censorTilesBeforeEvent: params.config.censorTilesBeforeEvent,
  });

  const isRulesProtected = isEventRulesProtected({
    status: params.status,
    setupModeEnabled: params.config.setupModeEnabled,
    censorTilesBeforeEvent: params.config.censorTilesBeforeEvent,
    showRulesWhenCensored: params.config.showRulesWhenCensored,
  });

  const isRecapProtected = isEventRecapProtected({
    status: params.status,
    setupModeEnabled: params.config.setupModeEnabled,
    censorTilesBeforeEvent: params.config.censorTilesBeforeEvent,
    recapVisibility: params.config.recapVisibility,
  });

  const previewImageUrl = resolveEventPreviewImage({
    coverImageUrl: params.config.coverImageUrl,
    censoredBoardImageUrl: params.config.censoredBoardImageUrl,
    boardImageUrl: realBoardImageUrl,
    status: params.status,
    setupModeEnabled: params.config.setupModeEnabled,
    censorTilesBeforeEvent: params.config.censorTilesBeforeEvent,
  });

  return {
    isProtected,
    isRulesProtected,
    isRecapProtected,
    realBoardImageUrl,
    realBoardImageLowResUrl,
    realRulesUrl,
    realRecapUrl,
    publicConfig: {
      ...params.config,
      boardImageUrl: isProtected ? null : realBoardImageUrl,
      boardImageLowResUrl: isProtected ? null : realBoardImageLowResUrl,
      rulesUrl: isRulesProtected ? null : realRulesUrl,
      recapUrl: isRecapProtected ? null : realRecapUrl,
      updatedAt: now,
    },
    privateConfig: {
      boardImageUrl: realBoardImageUrl,
      boardImageLowResUrl: realBoardImageLowResUrl,
      rulesUrl: realRulesUrl,
      recapUrl: realRecapUrl,
      updatedAt: now,
    },
    previewImageUrl,
  };
}

export type EventMetaConfigPatch = Pick<
  EventMeta,
  | 'title'
  | 'organizationName'
  | 'description'
  | 'coverImageUrl'
  | 'previewImageUrl'
  | 'setupModeEnabled'
  | 'censorTilesBeforeEvent'
  | 'enableOverviewPage'
  | 'startTime'
  | 'endTime'
  | 'recapUrl'
  | 'recapLabel'
  | 'updatedAt'
>;

export function buildEventMetaConfigPatch(params: {
  config: EventConfig;
  status: EventStatus;
  existingMeta?: EventMeta | null;
  realBoardImageUrl?: string | null;
  realRecapUrl?: string | null;
  now?: number;
}): EventMetaConfigPatch {
  const now = params.now ?? Date.now();
  const existing = params.existingMeta ?? null;
  const projection = projectBoardStorage({
    config: params.config,
    status: params.status,
    realBoardImageUrl: params.realBoardImageUrl,
    realRecapUrl: params.realRecapUrl,
    now,
  });
  const publicRecapUrl = projection.publicConfig.recapUrl ?? null;

  return {
    title: params.config.pageTitle || existing?.title || params.config.id,
    organizationName:
      params.config.organizationName ||
      existing?.organizationName ||
      'Community Platform',
    description: params.config.description ?? null,
    coverImageUrl: params.config.coverImageUrl ?? null,
    previewImageUrl: projection.previewImageUrl,
    setupModeEnabled: Boolean(params.config.setupModeEnabled),
    censorTilesBeforeEvent: Boolean(params.config.censorTilesBeforeEvent),
    enableOverviewPage: params.config.enableOverviewPage !== false,
    startTime: params.config.startTime ?? null,
    endTime: params.config.endTime ?? null,
    recapUrl: publicRecapUrl,
    recapLabel: publicRecapUrl ? params.config.recapLabel?.trim().slice(0, 40) || null : null,
    updatedAt: now,
  };
}

export function buildEventMetaFromConfig(params: {
  eventId: string;
  config: EventConfig;
  existingMeta?: EventMeta | null;
  status?: EventStatus;
  isHiddenFromHome?: boolean;
  isLegacyImport?: boolean;
  realBoardImageUrl?: string | null;
  now?: number;
}): EventMeta {
  const now = params.now ?? Date.now();
  const existing = params.existingMeta ?? null;
  const status: EventStatus = params.status ?? existing?.status ?? 'active';
  const isHiddenFromHome =
    status === 'archived'
      ? Boolean(params.isHiddenFromHome ?? existing?.isHiddenFromHome ?? false)
      : false;

  const patch = buildEventMetaConfigPatch({
    config: params.config,
    status,
    existingMeta: existing,
    realBoardImageUrl: params.realBoardImageUrl,
    now,
  });

  return {
    id: params.eventId,
    ...patch,
    title: params.config.pageTitle || existing?.title || params.eventId,
    status,
    isHiddenFromHome,
    isLegacyImport: params.isLegacyImport ?? existing?.isLegacyImport ?? false,
    createdAt: existing?.createdAt || params.config.createdAt || now,
  };
}

export function resolveFallbackActiveEventId(remainingEvents: EventMeta[]): string {
  const sorted = [...remainingEvents].sort(
    (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  );
  const publicActive = sorted.find(
    (ev) => ev.status === 'active' && !ev.setupModeEnabled
  );
  if (publicActive) return publicActive.id;

  const anyActive = sorted.find((ev) => ev.status === 'active');
  if (anyActive) return anyActive.id;

  const visibleArchived = sorted.find(
    (ev) => ev.status === 'archived' && !ev.isHiddenFromHome
  );
  if (visibleArchived) return visibleArchived.id;

  return sorted[0]?.id ?? 'default';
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

// ============================================================================
// Event Lifecycle Store Port & Deep Service
// ============================================================================

export interface InitialEventAdminInput {
  uid: string;
  discordId: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface CreateEventParams {
  id: string;
  title: string;
  organizationName?: string;
  description?: string | null;
  status?: EventStatus;
  isLegacyImport?: boolean;
  initialAdmins?: InitialEventAdminInput[];
  setAsActive?: boolean;
}

export interface UpdateEventLifecycleParams {
  eventId: string;
  status: EventStatus;
  isHiddenFromHome?: boolean;
}

export interface AssignEventStaffParams {
  eventId: string;
  role: EventRole;
  user?: UserProfile;
  uid?: string;
  fallbackMember?: EventMember | null;
  discordId?: string;
}

export interface PreRegisterUserParams {
  discordId: string;
  createdForEventId: string;
  isSiteAdmin?: boolean;
}

export interface SetUserSiteAdminParams {
  actorUid: string;
  targetUser: UserProfile;
  isSiteAdmin: boolean;
}

export interface UpdateSiteSettingsParams {
  activeEventId?: string;
  siteTitle?: string;
}

export interface EventLifecycleStore {
  getAppRegistry(): Promise<AppRegistryConfig | null>;
  saveAppRegistry(registry: AppRegistryConfig): Promise<void>;
  listEvents(): Promise<EventMeta[]>;
  getEventMeta(eventId: string): Promise<EventMeta | null>;
  createEventMeta(meta: EventMeta): Promise<void>;
  updateEventMeta(eventId: string, patch: Partial<EventMeta>): Promise<void>;
  deleteEventMeta(eventId: string): Promise<void>;
  getEventConfig(eventId: string): Promise<EventConfig | null>;
  updateEventConfig(eventId: string, patch: Partial<EventConfig>): Promise<void>;
  getEventPrivateConfig(eventId: string): Promise<EventPrivateConfig | null>;
  saveEventPrivateConfig(eventId: string, privateConfig: EventPrivateConfig): Promise<void>;
  updateEventPrivateRecap(eventId: string, recapUrl: string | null, now: number): Promise<void>;
  commitInitialEventBundle(params: {
    eventId: string;
    config: EventConfig;
    privateConfig: EventPrivateConfig;
    boardTiles: PackedTilesDoc;
    initialAdminMembers: EventMember[];
  }): Promise<void>;
  purgeDraftSubdocuments(eventId: string): Promise<void>;
  getUserProfile(uid: string): Promise<UserProfile | null>;
  saveUserProfile(profile: UserProfile): Promise<void>;
  updateUserSiteAdmin(uid: string, isSiteAdmin: boolean, now: number): Promise<void>;
  getEventMember(eventId: string, uid: string): Promise<EventMember | null>;
  saveEventMember(eventId: string, member: EventMember): Promise<void>;
  updateEventMemberRoleField(
    eventId: string,
    uid: string,
    role: EventRole,
    now: number
  ): Promise<void>;
  deleteEventMember(eventId: string, uid: string): Promise<void>;
}

export interface UpdateArchivedEventRecapParams {
  eventId: string;
  recapUrl: string | null;
  recapLabel: string | null;
  recapVisibility: EventConfig['recapVisibility'];
}

export interface EventLifecycleService {
  createEvent(params: CreateEventParams): Promise<EventMeta>;
  deleteDraftEvent(eventId: string): Promise<void>;
  updateEventLifecycle(params: UpdateEventLifecycleParams): Promise<void>;
  updateArchivedEventRecap(params: UpdateArchivedEventRecapParams): Promise<void>;
  assignEventStaff(
    params: AssignEventStaffParams
  ): Promise<{ user: UserProfile; member: EventMember }>;
  removeEventStaff(
    eventId: string,
    uid: string
  ): Promise<'demoted' | 'deleted' | 'not_found'>;
  setUserSiteAdmin(params: SetUserSiteAdminParams): Promise<void>;
  preRegisterUser(params: PreRegisterUserParams): Promise<UserProfile>;
  updateSiteSettings(params: UpdateSiteSettingsParams): Promise<void>;
}

export function createEventLifecycleService(
  store: EventLifecycleStore,
  nowFn: () => number = () => Date.now()
): EventLifecycleService {
  const updateSiteSettings = async (
    params: UpdateSiteSettingsParams
  ): Promise<void> => {
    const existing = await store.getAppRegistry();
    await store.saveAppRegistry({
      activeEventId: params.activeEventId ?? existing?.activeEventId ?? 'default',
      siteTitle:
        params.siteTitle?.trim() || existing?.siteTitle || 'OSRS Clan Bingo',
      updatedAt: nowFn(),
    });
  };

  const preRegisterUser = async (
    params: PreRegisterUserParams
  ): Promise<UserProfile> => {
    const cleanId = extractDiscordId(params.discordId);
    if (!isValidDiscordSnowflake(cleanId)) {
      throw new Error('Discord ID must be a valid 17-20 digit snowflake.');
    }

    const uid = makeUserUid(cleanId);
    const existing = await store.getUserProfile(uid);
    const now = nowFn();

    if (existing) {
      if (
        params.isSiteAdmin === undefined ||
        params.isSiteAdmin === existing.isSiteAdmin
      ) {
        return existing;
      }
      if (existing.isLegacyAccount) {
        throw new Error('Legacy accounts cannot be granted Site Admin permissions.');
      }

      const updated: UserProfile = {
        ...existing,
        isSiteAdmin: params.isSiteAdmin,
        updatedAt: now,
      };
      await store.saveUserProfile(updated);
      return updated;
    }

    const stub = buildPreJoinUserStub({
      discordId: cleanId,
      createdForEventId: params.createdForEventId,
      isSiteAdmin: params.isSiteAdmin,
      now,
    });
    await store.saveUserProfile(stub);
    return stub;
  };

  return {
    async createEvent(params) {
      const now = nowFn();
      const cleanId = slugifyEventId(params.id);
      if (!cleanId) {
        throw new Error(
          'Event ID is required (letters, numbers, dashes, underscores).'
        );
      }

      const existingMeta = await store.getEventMeta(cleanId);
      if (existingMeta) {
        throw new Error(`An event with ID "${cleanId}" already exists.`);
      }

      const status: EventStatus = params.status || 'draft';
      const setupModeEnabled = status === 'draft';
      const cleanTitle = params.title.trim() || 'New Bingo Event';
      const cleanOrg = params.organizationName?.trim() || 'Community Platform';
      const cleanDescription = params.description?.trim() || null;

      const initialConfig = buildDefaultEventConfig({
        id: cleanId,
        pageTitle: cleanTitle,
        boardTitle: `${cleanTitle} Board`,
        organizationName: cleanOrg,
        description: cleanDescription,
        evidenceLinkPolicy: DEFAULT_NEW_EVENT_EVIDENCE_POLICY,
        setupModeEnabled,
        createdAt: now,
        updatedAt: now,
      });

      const meta = buildEventMetaFromConfig({
        eventId: cleanId,
        config: initialConfig,
        status,
        isHiddenFromHome: false,
        isLegacyImport: Boolean(params.isLegacyImport),
        now,
      });

      const initialAdminMembers: EventMember[] = [];
      if (params.initialAdmins && params.initialAdmins.length > 0) {
        const seen = new Set<string>();
        for (const admin of params.initialAdmins) {
          if (seen.has(admin.uid)) continue;
          seen.add(admin.uid);
          initialAdminMembers.push({
            uid: admin.uid,
            discordId: admin.discordId,
            eventId: cleanId,
            role: 'event_admin',
            teamId: null,
            isCaptain: false,
            adminName: null,
            forceAdminName: false,
            displayName: admin.displayName,
            avatarUrl: admin.avatarUrl ?? null,
            updatedAt: now,
          });
        }
      }

      // Write EventMeta FIRST so Firestore rules see the event status for subdoc creates.
      await store.createEventMeta(meta);

      await store.commitInitialEventBundle({
        eventId: cleanId,
        config: initialConfig,
        privateConfig: {
          boardImageUrl: null,
          boardImageLowResUrl: null,
          rulesUrl: null,
          recapUrl: null,
          updatedAt: now,
        },
        boardTiles: {
          eventId: cleanId,
          tiles: {},
          tileOrder: [],
          version: 2,
          updatedAt: now,
        },
        initialAdminMembers,
      });

      if (params.setAsActive) {
        await updateSiteSettings({ activeEventId: cleanId });
      }

      return meta;
    },

    async deleteDraftEvent(eventId) {
      const meta = await store.getEventMeta(eventId);
      if (!meta) {
        throw new Error(`Event "${eventId}" does not exist.`);
      }
      if (meta.status !== 'draft') {
        throw new Error(
          'Only draft events can be permanently deleted. Archive active events instead.'
        );
      }

      // Purge subdocuments FIRST while isEventDraft(eventId) evaluates true.
      await store.purgeDraftSubdocuments(eventId);
      await store.deleteEventMeta(eventId);

      const registry = await store.getAppRegistry();
      if (registry?.activeEventId === eventId) {
        const remaining = (await store.listEvents()).filter(
          (e) => e.id !== eventId
        );
        const fallbackId = resolveFallbackActiveEventId(remaining);
        await store.saveAppRegistry({
          activeEventId: fallbackId,
          siteTitle: registry.siteTitle || 'OSRS Clan Bingo',
          updatedAt: nowFn(),
        });
      }
    },

    async updateEventLifecycle({ eventId, status, isHiddenFromHome }) {
      const now = nowFn();
      const [meta, config, privateConfig] = await Promise.all([
        store.getEventMeta(eventId),
        store.getEventConfig(eventId),
        store.getEventPrivateConfig(eventId).catch(() => null),
      ]);

      if (!meta) {
        throw new Error(`Event "${eventId}" not found.`);
      }

      const realBoardImageUrl =
        privateConfig?.boardImageUrl?.trim() ||
        config?.boardImageUrl?.trim() ||
        null;
      const realBoardImageLowResUrl =
        privateConfig?.boardImageLowResUrl?.trim() ||
        config?.boardImageLowResUrl?.trim() ||
        null;
      const realRulesUrl =
        privateConfig?.rulesUrl?.trim() ||
        config?.rulesUrl?.trim() ||
        null;
      const realRecapUrl =
        privateConfig?.recapUrl?.trim() ||
        config?.recapUrl?.trim() ||
        null;

      const baseConfig =
        config ??
        buildDefaultEventConfig({
          id: eventId,
          setupModeEnabled: meta.setupModeEnabled ?? false,
          censorTilesBeforeEvent: meta.censorTilesBeforeEvent ?? false,
          coverImageUrl: meta.coverImageUrl ?? null,
        });
      const wasArchived = meta.status === 'archived';
      const nextHidden = status === 'archived' ? Boolean(isHiddenFromHome) : false;

      if (wasArchived && status === 'archived') {
        // Only the allowed keys may be updated on an archived EventMeta doc.
        const projection = projectBoardStorage({
          config: baseConfig,
          status: 'archived',
          realBoardImageUrl,
          realBoardImageLowResUrl,
          realRulesUrl,
          realRecapUrl,
          now,
        });
        const publicRecapUrl = projection.publicConfig.recapUrl ?? null;
        await store.updateEventMeta(eventId, {
          status: 'archived',
          isHiddenFromHome: nextHidden,
          previewImageUrl: projection.previewImageUrl,
          recapUrl: publicRecapUrl,
          recapLabel: publicRecapUrl ? baseConfig.recapLabel?.trim().slice(0, 40) || null : null,
          updatedAt: now,
        });
        return;
      }

      if (!wasArchived && status === 'archived') {
        // Clear setup/censor flags and restore boardImageUrl, rulesUrl, and non-staff-only recapUrl BEFORE locking archived.
        const archivedConfig: EventConfig = {
          ...baseConfig,
          setupModeEnabled: false,
          censorTilesBeforeEvent: false,
        };
        const projection = projectBoardStorage({
          config: archivedConfig,
          status: 'archived',
          realBoardImageUrl,
          realBoardImageLowResUrl,
          realRulesUrl,
          realRecapUrl,
          now,
        });
        const publicRecapUrl = projection.publicConfig.recapUrl ?? null;
        if (config) {
          await store.updateEventConfig(eventId, {
            setupModeEnabled: false,
            censorTilesBeforeEvent: false,
            boardImageUrl: projection.publicConfig.boardImageUrl,
            boardImageLowResUrl: projection.publicConfig.boardImageLowResUrl,
            rulesUrl: projection.publicConfig.rulesUrl,
            recapUrl: projection.publicConfig.recapUrl,
            updatedAt: now,
          });
        }
        await store.updateEventMeta(eventId, {
          status: 'archived',
          isHiddenFromHome: nextHidden,
          setupModeEnabled: false,
          censorTilesBeforeEvent: false,
          previewImageUrl: projection.previewImageUrl,
          recapUrl: publicRecapUrl,
          recapLabel: publicRecapUrl ? archivedConfig.recapLabel?.trim().slice(0, 40) || null : null,
          updatedAt: now,
        });
        return;
      }

      const projection = projectBoardStorage({
        config: baseConfig,
        status,
        realBoardImageUrl,
        realBoardImageLowResUrl,
        realRulesUrl,
        realRecapUrl,
        now,
      });
      const publicRecapUrl = projection.publicConfig.recapUrl ?? null;
      const publicRecapLabel = publicRecapUrl
        ? baseConfig.recapLabel?.trim().slice(0, 40) || null
        : null;

      const needsPrivateBackfill =
        projection.isProtected ||
        projection.isRulesProtected ||
        (projection.isRecapProtected && Boolean(projection.realRecapUrl));

      const publicConfigPatch = {
        boardImageUrl: projection.publicConfig.boardImageUrl,
        boardImageLowResUrl: projection.publicConfig.boardImageLowResUrl,
        rulesUrl: projection.publicConfig.rulesUrl,
        recapUrl: projection.publicConfig.recapUrl,
        updatedAt: now,
      };

      if (wasArchived) {
        // Step 1: Unarchive EventMeta FIRST (only the allowed keys).
        await store.updateEventMeta(eventId, {
          status,
          isHiddenFromHome: false,
          previewImageUrl: projection.previewImageUrl,
          recapUrl: publicRecapUrl,
          recapLabel: publicRecapLabel,
          updatedAt: now,
        });
        // Step 2: Backfill config/private BEFORE stripping config/main.
        if (needsPrivateBackfill) {
          await store.saveEventPrivateConfig(eventId, projection.privateConfig);
        }
        // Step 3: Update config/main projection.
        if (config) {
          await store.updateEventConfig(eventId, publicConfigPatch);
        }
        return;
      }

      // Non-archived -> Non-archived: backfill config/private BEFORE stripping config/main.
      if (needsPrivateBackfill) {
        await store.saveEventPrivateConfig(eventId, projection.privateConfig);
      }
      await store.updateEventMeta(eventId, {
        status,
        isHiddenFromHome: false,
        previewImageUrl: projection.previewImageUrl,
        recapUrl: publicRecapUrl,
        recapLabel: publicRecapLabel,
        updatedAt: now,
      });
      if (config) {
        await store.updateEventConfig(eventId, publicConfigPatch);
      }
    },

    async updateArchivedEventRecap({ eventId, recapUrl, recapLabel, recapVisibility }) {
      const now = nowFn();
      const [meta, config, privateConfig] = await Promise.all([
        store.getEventMeta(eventId),
        store.getEventConfig(eventId),
        store.getEventPrivateConfig(eventId),
      ]);
      if (!meta) {
        throw new Error(`Event "${eventId}" not found.`);
      }

      const cleanUrl = recapUrl?.trim() || null;
      const cleanLabel = recapLabel?.trim().slice(0, 40) || null;
      const visibility = recapVisibility ?? 'archived_only';

      const baseConfig =
        config ??
        buildDefaultEventConfig({
          id: eventId,
          setupModeEnabled: meta.setupModeEnabled ?? false,
          censorTilesBeforeEvent: meta.censorTilesBeforeEvent ?? false,
          coverImageUrl: meta.coverImageUrl ?? null,
        });

      const projection = projectBoardStorage({
        config: {
          ...baseConfig,
          recapUrl: cleanUrl,
          recapLabel: cleanLabel,
          recapVisibility: visibility,
        },
        status: meta.status,
        realBoardImageUrl: privateConfig?.boardImageUrl ?? config?.boardImageUrl ?? null,
        realBoardImageLowResUrl:
          privateConfig?.boardImageLowResUrl ?? config?.boardImageLowResUrl ?? null,
        realRulesUrl: privateConfig?.rulesUrl ?? config?.rulesUrl ?? null,
        realRecapUrl: cleanUrl,
        now,
      });
      const publicRecapUrl = projection.publicConfig.recapUrl ?? null;
      const publicRecapLabel = publicRecapUrl ? cleanLabel : null;

      await store.updateEventPrivateRecap(eventId, cleanUrl, now);
      if (config) {
        await store.updateEventConfig(eventId, {
          recapUrl: publicRecapUrl,
          recapLabel: cleanLabel,
          recapVisibility: visibility,
          updatedAt: now,
        });
      }
      await store.updateEventMeta(eventId, {
        recapUrl: publicRecapUrl,
        recapLabel: publicRecapLabel,
        updatedAt: now,
      });
    },

    async assignEventStaff(params) {
      let targetUser: UserProfile;
      let eventConfig: EventConfig | null;
      let existingMember: EventMember | null;

      if (params.user) {
        targetUser = params.user;
        [eventConfig, existingMember] = await Promise.all([
          store.getEventConfig(params.eventId),
          store.getEventMember(params.eventId, targetUser.uid),
        ]);
      } else if (params.uid) {
        const [fetchedConfig, fetchedMember, fetchedUser] = await Promise.all([
          store.getEventConfig(params.eventId),
          store.getEventMember(params.eventId, params.uid),
          store.getUserProfile(params.uid),
        ]);
        eventConfig = fetchedConfig;
        existingMember = fetchedMember;
        if (fetchedUser) {
          targetUser = fetchedUser;
        } else {
          const fallbackSource = params.fallbackMember ?? existingMember;
          if (!fallbackSource) {
            throw new Error(`User "${params.uid}" not found.`);
          }
          targetUser = buildFallbackUserForEventMember(fallbackSource);
        }
      } else if (params.discordId) {
        targetUser = await preRegisterUser({
          discordId: params.discordId,
          createdForEventId: params.eventId,
        });
        [eventConfig, existingMember] = await Promise.all([
          store.getEventConfig(params.eventId),
          store.getEventMember(params.eventId, targetUser.uid),
        ]);
      } else {
        throw new Error('Either an existing user, a uid, or a Discord ID is required.');
      }

      if (targetUser.isLegacyAccount) {
        throw new Error('Legacy accounts cannot be assigned event staff roles.');
      }

      const { displayName, avatarUrl } = resolveMemberSnapshot({
        user: targetUser,
        adminName: existingMember?.adminName ?? null,
        forceAdminName: Boolean(existingMember?.forceAdminName),
        eventConfig: extractEventIdentityConfig(eventConfig),
      });

      const member: EventMember = {
        uid: targetUser.uid,
        discordId: targetUser.discordId,
        eventId: params.eventId,
        role: params.role,
        teamId: existingMember?.teamId ?? null,
        isCaptain: existingMember?.isCaptain ?? false,
        adminName: existingMember?.adminName ?? null,
        forceAdminName: Boolean(existingMember?.forceAdminName),
        displayName,
        avatarUrl,
        updatedAt: nowFn(),
      };

      await store.saveEventMember(params.eventId, member);
      return { user: targetUser, member };
    },

    async removeEventStaff(eventId, uid) {
      const member = await store.getEventMember(eventId, uid);
      if (!member) return 'not_found';

      if (member.teamId) {
        await store.updateEventMemberRoleField(eventId, uid, 'player', nowFn());
        return 'demoted';
      }

      await store.deleteEventMember(eventId, uid);
      return 'deleted';
    },

    async setUserSiteAdmin({ actorUid, targetUser, isSiteAdmin }) {
      if (targetUser.uid === actorUid) {
        throw new Error('You cannot change your own Site Admin status.');
      }
      if (targetUser.isLegacyAccount) {
        throw new Error('Legacy accounts cannot be granted Site Admin permissions.');
      }
      await store.updateUserSiteAdmin(targetUser.uid, isSiteAdmin, nowFn());
    },

    preRegisterUser,
    updateSiteSettings,
  };
}

// ============================================================================
// Rule-Checking In-Memory Adapter (Used by Vitest across the same seam)
// ============================================================================

const ARCHIVED_META_ALLOWED_KEYS = new Set([
  'status',
  'isHiddenFromHome',
  'previewImageUrl',
  'recapUrl',
  'recapLabel',
  'updatedAt',
]);

const ARCHIVED_CONFIG_RECAP_KEYS = new Set([
  'recapUrl',
  'recapLabel',
  'recapVisibility',
  'updatedAt',
]);

export interface InMemoryEventLifecycleState {
  appRegistry: AppRegistryConfig | null;
  events: Map<string, EventMeta>;
  configs: Map<string, EventConfig>;
  privateConfigs: Map<string, EventPrivateConfig>;
  boardTiles: Map<string, PackedTilesDoc>;
  boards: Map<string, { id: string; eventId: string }>;
  teamAccess: Map<string, { teamId: string; eventId: string }>;
  adjustments: Map<string, { id: string; eventId: string }>;
  standingsSummary: Map<string, { eventId: string }>;
  members: Map<string, EventMember>;
  teams: Map<string, { id: string; eventId: string; name: string }>;
  progress: Map<string, { teamId: string; eventId: string }>;
  submissions: Map<string, { id: string; eventId: string }>;
  users: Map<string, UserProfile>;
  opLog: string[];
}

export function createInMemoryEventLifecycleStore(
  initial?: Partial<{
    appRegistry: AppRegistryConfig | null;
    events: EventMeta[];
    configs: EventConfig[];
    privateConfigs: Array<{ eventId: string; config: EventPrivateConfig }>;
    boardTiles: PackedTilesDoc[];
    boards: Array<{ id: string; eventId: string }>;
    teamAccess: Array<{ teamId: string; eventId: string }>;
    adjustments: Array<{ id: string; eventId: string }>;
    standingsSummary: Array<{ eventId: string }>;
    members: EventMember[];
    teams: Array<{ id: string; eventId: string; name: string }>;
    progress: Array<{ teamId: string; eventId: string }>;
    submissions: Array<{ id: string; eventId: string }>;
    users: UserProfile[];
  }>
): EventLifecycleStore & { state: InMemoryEventLifecycleState } {
  const memberKey = (eventId: string, uid: string) => `${eventId}::${uid}`;
  const eventSubKey = (eventId: string, id: string) => `${eventId}::${id}`;

  const state: InMemoryEventLifecycleState = {
    appRegistry: initial?.appRegistry ? { ...initial.appRegistry } : null,
    events: new Map((initial?.events || []).map((e) => [e.id, { ...e }])),
    configs: new Map((initial?.configs || []).map((c) => [c.id, { ...c }])),
    privateConfigs: new Map(
      (initial?.privateConfigs || []).map((p) => [p.eventId, { ...p.config }])
    ),
    boardTiles: new Map(
      (initial?.boardTiles || []).map((b) => [b.eventId, { ...b }])
    ),
    boards: new Map(
      (initial?.boards || []).map((b) => [eventSubKey(b.eventId, b.id), { ...b }])
    ),
    teamAccess: new Map(
      (initial?.teamAccess || []).map((ta) => [
        eventSubKey(ta.eventId, ta.teamId),
        { ...ta },
      ])
    ),
    adjustments: new Map(
      (initial?.adjustments || []).map((a) => [
        eventSubKey(a.eventId, a.id),
        { ...a },
      ])
    ),
    standingsSummary: new Map(
      (initial?.standingsSummary || []).map((s) => [s.eventId, { ...s }])
    ),
    members: new Map(
      (initial?.members || []).map((m) => [memberKey(m.eventId, m.uid), { ...m }])
    ),
    teams: new Map(
      (initial?.teams || []).map((t) => [eventSubKey(t.eventId, t.id), { ...t }])
    ),
    progress: new Map(
      (initial?.progress || []).map((p) => [
        eventSubKey(p.eventId, p.teamId),
        { ...p },
      ])
    ),
    submissions: new Map(
      (initial?.submissions || []).map((s) => [
        eventSubKey(s.eventId, s.id),
        { ...s },
      ])
    ),
    users: new Map((initial?.users || []).map((u) => [u.uid, { ...u }])),
    opLog: [],
  };

  const assertNotArchivedForSubdoc = (eventId: string, opName: string) => {
    if (state.events.get(eventId)?.status === 'archived') {
      throw new Error(
        `Permission denied (${opName}): event "${eventId}" is archived.`
      );
    }
  };

  const assertDraft = (eventId: string, opName: string) => {
    if (state.events.get(eventId)?.status !== 'draft') {
      throw new Error(
        `Permission denied (${opName}): event "${eventId}" is not a draft.`
      );
    }
  };

  const deleteByEventPrefix = <T>(map: Map<string, T>, eventId: string) => {
    const prefix = `${eventId}::`;
    for (const key of Array.from(map.keys())) {
      if (key.startsWith(prefix)) {
        map.delete(key);
      }
    }
  };

  return {
    state,

    async getAppRegistry() {
      return state.appRegistry ? { ...state.appRegistry } : null;
    },

    async saveAppRegistry(registry) {
      state.opLog.push(`saveAppRegistry:${registry.activeEventId}`);
      state.appRegistry = { ...registry };
    },

    async listEvents() {
      return Array.from(state.events.values()).map((e) => ({ ...e }));
    },

    async getEventMeta(eventId) {
      const meta = state.events.get(eventId);
      return meta ? { ...meta } : null;
    },

    async createEventMeta(meta) {
      state.opLog.push(`createEventMeta:${meta.id}`);
      state.events.set(meta.id, { ...meta });
    },

    async updateEventMeta(eventId, patch) {
      const existing = state.events.get(eventId);
      if (!existing) {
        throw new Error(`Event "${eventId}" not found.`);
      }
      if (existing.status === 'archived') {
        const disallowed = Object.keys(patch).filter(
          (k) => !ARCHIVED_META_ALLOWED_KEYS.has(k)
        );
        if (disallowed.length > 0) {
          throw new Error(
            `Permission denied (updateEventMeta): archived event cannot modify [${disallowed.join(', ')}].`
          );
        }
      }
      state.opLog.push(`updateEventMeta:${eventId}:${patch.status ?? existing.status}`);
      state.events.set(eventId, { ...existing, ...patch });
    },

    async deleteEventMeta(eventId) {
      assertDraft(eventId, 'deleteEventMeta');
      state.opLog.push(`deleteEventMeta:${eventId}`);
      state.events.delete(eventId);
    },

    async getEventConfig(eventId) {
      const cfg = state.configs.get(eventId);
      return cfg ? { ...cfg } : null;
    },

    async updateEventConfig(eventId, patch) {
      const meta = state.events.get(eventId);
      if (meta?.status === 'archived') {
        const disallowed = Object.keys(patch).filter(
          (k) => !ARCHIVED_CONFIG_RECAP_KEYS.has(k)
        );
        if (disallowed.length > 0) {
          throw new Error(
            `Permission denied (updateEventConfig): archived event cannot modify [${disallowed.join(', ')}].`
          );
        }
      } else {
        assertNotArchivedForSubdoc(eventId, 'updateEventConfig');
      }
      const existing = state.configs.get(eventId);
      if (!existing) {
        throw new Error(`Config "${eventId}" not found.`);
      }
      state.opLog.push(`updateEventConfig:${eventId}`);
      state.configs.set(eventId, { ...existing, ...patch });
    },

    async getEventPrivateConfig(eventId) {
      const priv = state.privateConfigs.get(eventId);
      return priv ? { ...priv } : null;
    },

    async saveEventPrivateConfig(eventId, privateConfig) {
      assertNotArchivedForSubdoc(eventId, 'saveEventPrivateConfig');
      state.opLog.push(`saveEventPrivateConfig:${eventId}`);
      state.privateConfigs.set(eventId, { ...privateConfig });
    },

    async updateEventPrivateRecap(eventId, recapUrl, now) {
      state.opLog.push(`updateEventPrivateRecap:${eventId}`);
      const existing = state.privateConfigs.get(eventId);
      if (existing) {
        state.privateConfigs.set(eventId, { ...existing, recapUrl, updatedAt: now });
      } else {
        state.privateConfigs.set(eventId, {
          boardImageUrl: null,
          boardImageLowResUrl: null,
          rulesUrl: null,
          recapUrl,
          updatedAt: now,
        });
      }
    },

    async commitInitialEventBundle({
      eventId,
      config,
      privateConfig,
      boardTiles,
      initialAdminMembers,
    }) {
      if (!state.events.has(eventId)) {
        throw new Error(
          `EventMeta "${eventId}" must be created before committing initial bundle.`
        );
      }
      state.opLog.push(`commitInitialEventBundle:${eventId}`);
      state.configs.set(eventId, { ...config });
      state.privateConfigs.set(eventId, { ...privateConfig });
      state.boardTiles.set(eventId, { ...boardTiles });
      for (const m of initialAdminMembers) {
        state.members.set(memberKey(eventId, m.uid), { ...m });
      }
    },

    async purgeDraftSubdocuments(eventId) {
      assertDraft(eventId, 'purgeDraftSubdocuments');
      state.opLog.push(`purgeDraftSubdocuments:${eventId}`);
      deleteByEventPrefix(state.members, eventId);
      deleteByEventPrefix(state.teams, eventId);
      deleteByEventPrefix(state.progress, eventId);
      deleteByEventPrefix(state.submissions, eventId);
      deleteByEventPrefix(state.boards, eventId);
      deleteByEventPrefix(state.teamAccess, eventId);
      deleteByEventPrefix(state.adjustments, eventId);
      state.standingsSummary.delete(eventId);
      state.configs.delete(eventId);
      state.privateConfigs.delete(eventId);
      state.boardTiles.delete(eventId);
    },

    async getUserProfile(uid) {
      const u = state.users.get(uid);
      return u ? { ...u } : null;
    },

    async saveUserProfile(profile) {
      state.opLog.push(`saveUserProfile:${profile.uid}`);
      state.users.set(profile.uid, { ...profile });
    },

    async updateUserSiteAdmin(uid, isSiteAdmin, now) {
      const existing = state.users.get(uid);
      if (!existing) {
        throw new Error(`User "${uid}" not found.`);
      }
      state.opLog.push(`updateUserSiteAdmin:${uid}:${isSiteAdmin}`);
      state.users.set(uid, { ...existing, isSiteAdmin, updatedAt: now });
    },

    async getEventMember(eventId, uid) {
      const m = state.members.get(memberKey(eventId, uid));
      return m ? { ...m } : null;
    },

    async saveEventMember(eventId, member) {
      // In firestore.rules, isSiteAdmin() may manage event members even on archived events.
      state.opLog.push(`saveEventMember:${eventId}:${member.uid}`);
      state.members.set(memberKey(eventId, member.uid), { ...member });
    },

    async updateEventMemberRoleField(eventId, uid, role, now) {
      const key = memberKey(eventId, uid);
      const existing = state.members.get(key);
      if (!existing) {
        throw new Error(`Member "${uid}" not found in "${eventId}".`);
      }
      state.opLog.push(`updateEventMemberRoleField:${eventId}:${uid}:${role}`);
      state.members.set(key, { ...existing, role, updatedAt: now });
    },

    async deleteEventMember(eventId, uid) {
      state.opLog.push(`deleteEventMember:${eventId}:${uid}`);
      state.members.delete(memberKey(eventId, uid));
    },
  };
}
