import { getDoc, setDoc, type WriteBatch } from 'firebase/firestore';
import {
  adjustmentDocRef,
  eventMemberDocRef,
  submissionDocRef,
  teamAccessDocRef,
  teamDocRef,
} from '../services/converters';
import { commitInChunks } from '../services/firestore/shared';
import {
  createEvent,
  preRegisterUser,
  updateEventLifecycle,
  updateSiteSettings,
} from '../services/firestore/eventLifecycle';
import { firestoreBoardPersistence } from '../services/firestore/board';
import { recalculateAllEventProgress } from '../services/firestore/submission';
import { buildDefaultEventConfig } from '../domain/eventLifecycle';
import { TEAM_COLOR_PALETTE } from '../domain/teamColors';
import type { DevSignInPayload } from '../domain/authSession';
import type {
  BoardIndexEntry,
  EventMember,
  ScoreAdjustment,
  Submission,
  TeamDefinition,
  TileDefinition,
  TileShape,
  UserProfile,
} from '../types';
import {
  DEV_PERSONAS,
  buildDevPersonaSignInPayload,
  type MockPersonaKey,
} from './personas';

function assertDevMode(): void {
  if (!import.meta.env.DEV) {
    throw new Error('Dev Firestore seeding helpers are only available in local development mode.');
  }
}

export async function seedTeam(
  team: TeamDefinition,
  eventId: string = 'default'
): Promise<void> {
  assertDevMode();
  const ref = teamDocRef(eventId, team.id);
  const existing = await getDoc(ref);
  await setDoc(
    ref,
    {
      ...team,
      createdAt: existing.exists() ? existing.data().createdAt : team.createdAt,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
}

export async function seedEventMember(
  eventId: string,
  member: EventMember
): Promise<void> {
  assertDevMode();
  await setDoc(
    eventMemberDocRef(eventId, member.uid),
    {
      ...member,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
}

export async function seedSubmissionsBatch(
  eventId: string,
  submissions: Submission[]
): Promise<void> {
  assertDevMode();
  const ops = submissions.map(
    (sub) => (batch: WriteBatch) => batch.set(submissionDocRef(eventId, sub.id), sub)
  );
  await commitInChunks(ops);
}

export interface SeedFullTestDatabaseParams {
  isCurrentUserSiteAdmin: boolean;
  signInAsDevUser: (
    payload: DevSignInPayload,
    personaKey: MockPersonaKey | null
  ) => Promise<UserProfile>;
}

export const STANDARD_SEED_EVENT_ID = 'event_2026_test';
export const MULTI_BOARD_SEED_EVENT_ID = 'event_expedition_race_test';

export async function seedFullTestDatabase({
  isCurrentUserSiteAdmin,
  signInAsDevUser,
}: SeedFullTestDatabaseParams): Promise<{ seedEventId: string }> {
  assertDevMode();

  const seedEventId = STANDARD_SEED_EVENT_ID;
  const archivedEventId = 'event_2025_archive';
  const draftEventId = 'event_2027_draft';
  const now = Date.now();

  // Step 1: Sign in as Site Admin to create events and assign explicit event staff
  if (!isCurrentUserSiteAdmin) {
    await signInAsDevUser(
      buildDevPersonaSignInPayload('site_admin', seedEventId),
      'site_admin'
    );
  }

  const eventAdminPersona = DEV_PERSONAS.event_admin.profile!;
  const eventModPersona = DEV_PERSONAS.event_mod.profile!;

  const tryCreate = async (params: Parameters<typeof createEvent>[0]) => {
    try {
      await createEvent(params);
    } catch (err) {
      if (!(err instanceof Error && err.message.includes('already exists'))) {
        throw err;
      }
    }
  };

  await tryCreate({
    id: seedEventId,
    title: 'Gielinor Championship 2026',
    organizationName: 'AU OSRS Community',
    description: 'Live 16-tile hex & polygon clan championship across GWD, Raids, and Slayer.',
    status: 'active',
    initialAdmins: [
      {
        uid: eventAdminPersona.uid,
        discordId: eventAdminPersona.discordId,
        displayName: eventAdminPersona.displayName,
        avatarUrl: eventAdminPersona.avatarUrl,
      },
    ],
  });

  await tryCreate({
    id: archivedEventId,
    title: 'Winter Bingo 2025 (Archive)',
    organizationName: 'AU OSRS Community',
    description: 'Completed historical bingo event preserved in read-only mode.',
    status: 'draft',
    initialAdmins: [
      {
        uid: eventAdminPersona.uid,
        discordId: eventAdminPersona.discordId,
        displayName: eventAdminPersona.displayName,
        avatarUrl: eventAdminPersona.avatarUrl,
      },
    ],
  });

  await tryCreate({
    id: draftEventId,
    title: 'Summer Bingo 2027 (Draft)',
    organizationName: 'AU OSRS Community',
    description: 'Upcoming event still in preparation by assigned event staff.',
    status: 'draft',
    initialAdmins: [
      {
        uid: eventAdminPersona.uid,
        discordId: eventAdminPersona.discordId,
        displayName: eventAdminPersona.displayName,
        avatarUrl: eventAdminPersona.avatarUrl,
      },
    ],
  });

  await updateSiteSettings({ activeEventId: seedEventId, siteTitle: 'OSRS Clan Bingo' });

  // Assign Event Mod explicitly on seed event
  await seedEventMember(seedEventId, {
    uid: eventModPersona.uid,
    discordId: eventModPersona.discordId,
    eventId: seedEventId,
    role: 'event_mod',
    teamId: null,
    isCaptain: false,
    adminName: null,
    forceAdminName: false,
    displayName: eventModPersona.displayName,
    avatarUrl: eventModPersona.avatarUrl ?? null,
    updatedAt: now,
  });

  // Step 2: Switch to assigned Event Admin to seed board, teams, members, and submissions
  await signInAsDevUser(
    buildDevPersonaSignInPayload('event_admin', seedEventId),
    'event_admin'
  );

  const seedConfig = buildDefaultEventConfig({
    id: seedEventId,
    pageTitle: 'Gielinor Championship 2026',
    boardTitle: 'Championship Hex & Polygon Board',
    organizationName: 'AU OSRS Community',
    description: 'Live 16-tile hex & polygon clan championship across GWD, Raids, and Slayer.',
    boardVisibility: 'public' as const,
    setupModeEnabled: false,
    censorTilesBeforeEvent: false,
    scoreOnVerifiedOnly: true,
    unlockOnVerifiedOnly: false,
    enableOverviewPage: true,
    startTime: now - 86400000 * 3,
    endTime: now + 86400000 * 7,
    welcomeMessage: 'Submit RuneLite drop screenshots with chat timestamp visible!',
  });

  // Build 16 varied polygon tiles with DNF prerequisites
  const shapes: TileShape[] = ['hexagon', 'hexagon', 'diamond', 'triangle', 'rectangle', 'circle'];
  const tiers = ['easy', 'medium', 'hard', 'elite'];
  const tileNames = [
    'Barrows Gloves', 'Fire Cape', 'Berserker Ring', 'Sarachnis Cudgel',
    'Zulrah Unique', 'Vorkath Head', 'Dragon Warhammer', 'Osmumten Fang',
    'Bandos Tassets', 'Armadyl Crossbow', 'Cerberus Crystal', 'Voidwaker Blade',
    'Torva Platebody', 'Tumeken Shadow', 'Twisted Bow', 'Infernal Cape',
  ];

  const seededTiles: Record<string, TileDefinition> = {};
  const seededOrder: string[] = [];

  tileNames.forEach((name, i) => {
    const id = `T${i + 1}`;
    const col = i % 4;
    const row = Math.floor(i / 4);
    const prereqs: string[][] =
      row === 0
        ? []
        : row === 1
        ? [[`T${col + 1}`]]
        : row === 2
        ? [[`T${col + 5}`, `T${((col + 1) % 4) + 5}`]]
        : [[`T${col + 9}`], [`T${((col + 2) % 4) + 9}`]];

    seededTiles[id] = {
      id,
      docId: id,
      name,
      description: `Obtain ${name} and submit screenshot evidence with timestamp.`,
      points: (row + 1) * 2 + (col === 3 ? 2 : 0),
      shape: shapes[i % shapes.length],
      polygonPoints: [],
      bounds: {
        x: 340 + col * 580 + (row % 2 === 1 ? 140 : 0),
        y: 180 + row * 420,
        width: 300,
        height: 250,
      },
      rotation: 0,
      prerequisites: prereqs,
      overrides: null,
      iconUrl: null,
      wikiUrl: `https://oldschool.runescape.wiki/w/${encodeURIComponent(name.replace(/\s+/g, '_'))}`,
      tier: tiers[row],
      category: 'pvm',
      isCensored: false,
      customStyles: null,
    };
    seededOrder.push(id);
  });

  await firestoreBoardPersistence.saveBoard({
    eventId: seedEventId,
    document: {
      config: seedConfig,
      tiles: seededTiles,
      tileOrder: seededOrder,
    },
    updatedAt: now,
  });

  // Seed 8 real Discord users (including 2 pre-registered hasLoggedIn: false users!)
  const zamCapt = await preRegisterUser({
    discordId: '100000000000000004',
    createdForEventId: seedEventId,
  });
  const zamP1 = await preRegisterUser({
    discordId: '100000000000000005',
    createdForEventId: seedEventId,
  });
  const zamPreJoin = await preRegisterUser({
    discordId: '100000000000000011',
    createdForEventId: seedEventId,
  });
  const siteAdminPlayer = await preRegisterUser({
    discordId: '100000000000000001',
    createdForEventId: seedEventId,
  });

  const saraCapt = await preRegisterUser({
    discordId: '100000000000000006',
    createdForEventId: seedEventId,
  });
  const saraPreJoin = await preRegisterUser({
    discordId: '100000000000000012',
    createdForEventId: seedEventId,
  });

  const guthCapt = await preRegisterUser({
    discordId: '100000000000000013',
    createdForEventId: seedEventId,
  });
  const armaCapt = await preRegisterUser({
    discordId: '100000000000000014',
    createdForEventId: seedEventId,
  });

  const crimson = TEAM_COLOR_PALETTE[0].hex;
  const orange = TEAM_COLOR_PALETTE[1].hex;
  const gold = TEAM_COLOR_PALETTE[2].hex;
  const emerald = TEAM_COLOR_PALETTE[4].hex;
  const blue = TEAM_COLOR_PALETTE[6].hex;

  const seedTeams: TeamDefinition[] = [
    {
      id: 'team_zamorak',
      name: 'Order of Zamorak',
      primaryColor: crimson,
      secondaryColor: gold,
      color: crimson,
      captainId: zamCapt.uid,
      captainName: 'ChaosLord',
      iconUrl: null,
      bannerUrl: null,
      members: ['ChaosLord', 'BloodMage', 'PreJoinZamorak', 'Zezima'],
      roster: [
        { uid: zamCapt.uid, discordId: zamCapt.discordId, displayName: 'ChaosLord', avatarUrl: zamCapt.avatarUrl, isCaptain: true, isLegacyAccount: false, hasLoggedIn: zamCapt.hasLoggedIn },
        { uid: zamP1.uid, discordId: zamP1.discordId, displayName: 'BloodMage', avatarUrl: zamP1.avatarUrl, isCaptain: false, isLegacyAccount: false, hasLoggedIn: zamP1.hasLoggedIn },
        { uid: zamPreJoin.uid, discordId: zamPreJoin.discordId, displayName: 'PreJoinZamorak', avatarUrl: null, isCaptain: false, isLegacyAccount: false, hasLoggedIn: false },
        { uid: siteAdminPlayer.uid, discordId: siteAdminPlayer.discordId, displayName: 'Zezima', avatarUrl: siteAdminPlayer.avatarUrl, isCaptain: false, isLegacyAccount: false, hasLoggedIn: siteAdminPlayer.hasLoggedIn },
      ],
      votedMvpIds: [zamP1.uid],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'team_saradomin',
      name: 'Saradomin Knights',
      primaryColor: blue,
      secondaryColor: blue,
      color: blue,
      captainId: saraCapt.uid,
      captainName: 'HolyPaladin',
      iconUrl: null,
      bannerUrl: null,
      members: ['HolyPaladin', 'PreJoinSaradomin'],
      roster: [
        { uid: saraCapt.uid, discordId: saraCapt.discordId, displayName: 'HolyPaladin', avatarUrl: saraCapt.avatarUrl, isCaptain: true, isLegacyAccount: false, hasLoggedIn: saraCapt.hasLoggedIn },
        { uid: saraPreJoin.uid, discordId: saraPreJoin.discordId, displayName: 'PreJoinSaradomin', avatarUrl: null, isCaptain: false, isLegacyAccount: false, hasLoggedIn: false },
      ],
      votedMvpIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'team_guthix',
      name: 'Guthix Druids',
      primaryColor: emerald,
      secondaryColor: gold,
      color: emerald,
      captainId: guthCapt.uid,
      captainName: 'NatureWarden',
      iconUrl: null,
      bannerUrl: null,
      members: ['NatureWarden'],
      roster: [
        { uid: guthCapt.uid, discordId: guthCapt.discordId, displayName: 'NatureWarden', avatarUrl: null, isCaptain: true, isLegacyAccount: false, hasLoggedIn: false },
      ],
      votedMvpIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'team_armadyl',
      name: 'Armadyl Aviansie',
      primaryColor: gold,
      secondaryColor: orange,
      color: gold,
      captainId: armaCapt.uid,
      captainName: 'SkyAvianse',
      iconUrl: null,
      bannerUrl: null,
      members: ['SkyAvianse'],
      roster: [
        { uid: armaCapt.uid, discordId: armaCapt.discordId, displayName: 'SkyAvianse', avatarUrl: null, isCaptain: true, isLegacyAccount: false, hasLoggedIn: false },
      ],
      votedMvpIds: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const t of seedTeams) {
    await seedTeam(t, seedEventId);
    for (const r of t.roster) {
      await seedEventMember(seedEventId, {
        uid: r.uid,
        discordId: r.discordId,
        eventId: seedEventId,
        role: 'player',
        teamId: t.id,
        isCaptain: r.isCaptain,
        adminName: r.displayName,
        forceAdminName: false,
        displayName: r.displayName,
        avatarUrl: r.avatarUrl,
        updatedAt: now,
      });
    }
  }

  // Seed realistic submissions across all statuses
  const sampleSubs: Submission[] = [
    {
      id: 'seed_sub_zam_1',
      eventId: seedEventId,
      tileId: 'T1',
      tileName: 'Barrows Gloves',
      teamId: 'team_zamorak',
      teamName: 'Order of Zamorak',
      submittedBy: { uid: zamCapt.uid, discordId: zamCapt.discordId, displayName: 'ChaosLord' },
      contributingPlayerIds: [zamCapt.uid, zamP1.uid],
      contributingPlayers: ['ChaosLord', 'BloodMage'],
      evidence: [{ id: 'ev1', label: 'Quest Complete', url: 'https://i.imgur.com/5j2jEla.jpeg' }],
      evidenceUrl: 'https://i.imgur.com/5j2jEla.jpeg',
      notes: 'Unlocked Barrows Gloves early!',
      status: 'verified',
      adminFeedback: null,
      reviewedBy: { discordId: '100000000000000001', displayName: 'Zezima' },
      reviewedAt: now - 3600000 * 30,
      submittedAt: now - 3600000 * 32,
      completedAt: now - 3600000 * 32,
      isArchived: false,
      history: [
        {
          timestamp: now - 3600000 * 32,
          action: 'Create Submission',
          actorId: zamCapt.uid,
          actorName: 'ChaosLord',
          changes: [{ field: 'Status', from: 'N/A', to: 'submitted' }],
        },
        {
          timestamp: now - 3600000 * 30,
          action: 'Admin: verified',
          actorId: 'discord_100000000000000001',
          actorName: 'Zezima',
          changes: [{ field: 'Status', from: 'submitted', to: 'verified' }],
        },
      ],
    },
    {
      id: 'seed_sub_zam_2',
      eventId: seedEventId,
      tileId: 'T2',
      tileName: 'Fire Cape',
      teamId: 'team_zamorak',
      teamName: 'Order of Zamorak',
      submittedBy: { uid: zamP1.uid, discordId: zamP1.discordId, displayName: 'BloodMage' },
      contributingPlayerIds: [zamP1.uid],
      contributingPlayers: ['BloodMage'],
      evidence: [{ id: 'ev2', label: 'Jad Kill', url: 'https://i.imgur.com/7JFMvzR.jpeg' }],
      evidenceUrl: 'https://i.imgur.com/7JFMvzR.jpeg',
      notes: '42 minute cape',
      status: 'verified',
      adminFeedback: null,
      reviewedBy: { discordId: '100000000000000003', displayName: 'Mod Gielinor' },
      reviewedAt: now - 3600000 * 18,
      submittedAt: now - 3600000 * 20,
      completedAt: now - 3600000 * 20,
      isArchived: false,
      history: [],
    },
    {
      id: 'seed_sub_zam_5',
      eventId: seedEventId,
      tileId: 'T5',
      tileName: 'Zulrah Unique',
      teamId: 'team_zamorak',
      teamName: 'Order of Zamorak',
      submittedBy: { uid: zamCapt.uid, discordId: zamCapt.discordId, displayName: 'ChaosLord' },
      contributingPlayerIds: [zamCapt.uid],
      contributingPlayers: ['ChaosLord'],
      evidence: [{ id: 'ev3', label: 'Tanz Fang', url: 'https://i.imgur.com/5j2jEla.jpeg' }],
      evidenceUrl: 'https://i.imgur.com/5j2jEla.jpeg',
      notes: 'Pending mod review',
      status: 'submitted',
      adminFeedback: null,
      reviewedBy: null,
      reviewedAt: null,
      submittedAt: now - 3600000 * 2,
      completedAt: now - 3600000 * 2,
      isArchived: false,
      history: [],
    },
    {
      id: 'seed_sub_sara_1',
      eventId: seedEventId,
      tileId: 'T1',
      tileName: 'Barrows Gloves',
      teamId: 'team_saradomin',
      teamName: 'Saradomin Knights',
      submittedBy: { uid: saraCapt.uid, discordId: saraCapt.discordId, displayName: 'HolyPaladin' },
      contributingPlayerIds: [saraCapt.uid],
      contributingPlayers: ['HolyPaladin'],
      evidence: [{ id: 'ev4', label: 'RFD Chest', url: 'https://i.imgur.com/7JFMvzR.jpeg' }],
      evidenceUrl: 'https://i.imgur.com/7JFMvzR.jpeg',
      notes: 'Done!',
      status: 'verified',
      adminFeedback: null,
      reviewedBy: { discordId: '100000000000000001', displayName: 'Zezima' },
      reviewedAt: now - 3600000 * 26,
      submittedAt: now - 3600000 * 27,
      completedAt: now - 3600000 * 27,
      isArchived: false,
      history: [],
    },
    {
      id: 'seed_sub_sara_2',
      eventId: seedEventId,
      tileId: 'T2',
      tileName: 'Fire Cape',
      teamId: 'team_saradomin',
      teamName: 'Saradomin Knights',
      submittedBy: { uid: saraCapt.uid, discordId: saraCapt.discordId, displayName: 'HolyPaladin' },
      contributingPlayerIds: [saraCapt.uid],
      contributingPlayers: ['HolyPaladin'],
      evidence: [{ id: 'ev5', label: 'Cropped Pic', url: 'https://i.imgur.com/5j2jEla.jpeg' }],
      evidenceUrl: 'https://i.imgur.com/5j2jEla.jpeg',
      notes: 'Forgot timestamp',
      status: 'needs_action',
      adminFeedback: 'Missing in-game timestamp or chat log verification',
      reviewedBy: { discordId: '100000000000000003', displayName: 'Mod Gielinor' },
      reviewedAt: now - 3600000 * 4,
      submittedAt: now - 3600000 * 5,
      completedAt: null,
      isArchived: false,
      history: [],
    },
    {
      id: 'seed_sub_guth_1',
      eventId: seedEventId,
      tileId: 'T3',
      tileName: 'Berserker Ring',
      teamId: 'team_guthix',
      teamName: 'Guthix Druids',
      submittedBy: { uid: guthCapt.uid, discordId: guthCapt.discordId, displayName: 'NatureWarden' },
      contributingPlayerIds: [guthCapt.uid],
      contributingPlayers: ['NatureWarden'],
      evidence: [{ id: 'ev6', label: '1/2 KC', url: 'https://i.imgur.com/5j2jEla.jpeg' }],
      evidenceUrl: 'https://i.imgur.com/5j2jEla.jpeg',
      notes: 'Draft saved mid-trip',
      status: 'partially_complete',
      adminFeedback: null,
      reviewedBy: null,
      reviewedAt: null,
      submittedAt: now - 3600000,
      completedAt: null,
      isArchived: false,
      history: [],
    },
  ];

  await seedSubmissionsBatch(seedEventId, sampleSubs);

  await recalculateAllEventProgress(seedEventId);
  await updateEventLifecycle({
    eventId: archivedEventId,
    status: 'archived',
    isHiddenFromHome: false,
  });

  return { seedEventId };
}

/**
 * Seeds a 3-board spoiler-gated race preset (`event_expedition_race_test`) sharing the same
 * persona accounts and team IDs (`team_zamorak`, `team_saradomin`, `team_guthix`).
 */
export async function seedMultiBoardRaceEvent({
  isCurrentUserSiteAdmin,
  signInAsDevUser,
}: SeedFullTestDatabaseParams): Promise<{ seedEventId: string }> {
  assertDevMode();

  const raceEventId = MULTI_BOARD_SEED_EVENT_ID;
  const now = Date.now();

  if (!isCurrentUserSiteAdmin) {
    await signInAsDevUser(
      buildDevPersonaSignInPayload('site_admin', raceEventId),
      'site_admin'
    );
  }

  const eventAdminPersona = DEV_PERSONAS.event_admin.profile!;
  const eventModPersona = DEV_PERSONAS.event_mod.profile!;

  try {
    await createEvent({
      id: raceEventId,
      title: 'Gielinor Expedition Race (Multi-Board)',
      organizationName: 'Dev Sandbox Clan',
      description:
        '3-board spoiler-gated race preset with auto-bonus tiles, captain-only submissions, and Standings Only scoreboard.',
      status: 'active',
      initialAdmins: [
        {
          uid: eventAdminPersona.uid,
          discordId: eventAdminPersona.discordId,
          displayName: eventAdminPersona.displayName,
          avatarUrl: eventAdminPersona.avatarUrl,
        },
      ],
    });
  } catch (err) {
    if (!(err instanceof Error && err.message.includes('already exists'))) {
      throw err;
    }
  }

  await seedEventMember(raceEventId, {
    uid: eventModPersona.uid,
    discordId: eventModPersona.discordId,
    eventId: raceEventId,
    role: 'event_mod',
    teamId: null,
    isCaptain: false,
    adminName: null,
    forceAdminName: false,
    displayName: eventModPersona.displayName,
    avatarUrl: eventModPersona.avatarUrl ?? null,
    updatedAt: now,
  });

  await signInAsDevUser(
    buildDevPersonaSignInPayload('event_admin', raceEventId),
    'event_admin'
  );

  const boards: BoardIndexEntry[] = [
    {
      id: 'tier_1',
      order: 0,
      title: 'Lumbridge Foothills',
      hideTitleUntilUnlocked: false,
      coverImageUrl: null,
      censoredBoardImageUrl: null,
      unlockConditions: [],
    },
    {
      id: 'tier_2',
      order: 1,
      title: 'Morytania Depths',
      hideTitleUntilUnlocked: true,
      coverImageUrl: null,
      censoredBoardImageUrl: null,
      unlockConditions: [
        {
          allOf: [
            { type: 'board_points', boardIds: ['tier_1'], minPoints: 10 },
            { type: 'tile', tileId: 'F_GATE' },
          ],
        },
      ],
    },
    {
      id: 'tier_3',
      order: 2,
      title: 'Wilderness Summit',
      hideTitleUntilUnlocked: true,
      coverImageUrl: null,
      censoredBoardImageUrl: null,
      unlockConditions: [
        {
          allOf: [
            { type: 'board_points', boardIds: ['tier_2'], minPoints: 15 },
            { type: 'tile', tileId: 'D_GATE' },
          ],
        },
      ],
    },
  ];

  const raceConfig = buildDefaultEventConfig({
    id: raceEventId,
    pageTitle: 'Gielinor Expedition Race (Multi-Board)',
    boardTitle: 'Lumbridge Foothills',
    organizationName: 'Dev Sandbox Clan',
    description:
      '3-board spoiler-gated race preset with auto-bonus tiles, captain-only submissions, and Standings Only scoreboard.',
    boardVisibility: 'private',
    scoreboardVisibility: 'public',
    scoringMode: 'board_race',
    captainOnlySubmissions: true,
    scoreOnVerifiedOnly: true,
    boardUnlockOnVerifiedOnly: true,
    unlockOnVerifiedOnly: false,
    setupModeEnabled: false,
    censorTilesBeforeEvent: false,
    enableOverviewPage: true,
    boards,
    raceFinishConditions: [{ allOf: [{ type: 'tile', tileId: 'S_FINISH' }] }],
    startTime: now - 86400000 * 2,
    endTime: now + 86400000 * 5,
    welcomeMessage:
      'Captains submit screenshots. Reach each board point threshold and clear the gate tile to advance.',
  });

  const makeTile = (
    opts: Pick<TileDefinition, 'id' | 'boardId' | 'name' | 'description' | 'points' | 'shape'> & {
      x: number;
      y: number;
      isBonusTile?: boolean;
      autoCompleteOnUnlock?: boolean;
      unlockConditions?: TileDefinition['unlockConditions'];
    }
  ): TileDefinition => ({
    id: opts.id,
    docId: opts.id,
    boardId: opts.boardId,
    name: opts.name,
    description: opts.description,
    points: opts.points,
    shape: opts.shape,
    polygonPoints: [],
    bounds: { x: opts.x, y: opts.y, width: 340, height: 270 },
    rotation: 0,
    prerequisites: [],
    unlockConditions: opts.unlockConditions ?? [],
    isBonusTile: Boolean(opts.isBonusTile),
    autoCompleteOnUnlock: Boolean(opts.autoCompleteOnUnlock),
    overrides: null,
    iconUrl: null,
    wikiUrl: null,
    tier: opts.isBonusTile ? 'bonus' : 'standard',
    category: opts.isBonusTile ? 'bonus' : 'pvm',
    isCensored: false,
    customStyles: null,
  });

  const raceTiles: Record<string, TileDefinition> = {
    // Tier 1: Lumbridge Foothills
    F1: makeTile({
      id: 'F1',
      boardId: 'tier_1',
      name: 'Goblin Mail',
      description: 'Obtain a Goblin Mail drop with chat timestamp visible.',
      points: 3,
      shape: 'hexagon',
      x: 320,
      y: 420,
    }),
    F2: makeTile({
      id: 'F2',
      boardId: 'tier_1',
      name: 'Cowhide Stack',
      description: 'Collect 250 cowhides during the event window.',
      points: 3,
      shape: 'hexagon',
      x: 820,
      y: 420,
    }),
    F3: makeTile({
      id: 'F3',
      boardId: 'tier_1',
      name: 'Mithril Scimitar',
      description: 'Obtain a Mithril Scimitar as a monster drop.',
      points: 4,
      shape: 'diamond',
      x: 1320,
      y: 420,
    }),
    F_GATE: makeTile({
      id: 'F_GATE',
      boardId: 'tier_1',
      name: 'Expedition Gate I',
      description: 'Mandatory gate tile to unlock Morytania Depths (0 pts).',
      points: 0,
      shape: 'circle',
      x: 1840,
      y: 420,
    }),
    F_BONUS: makeTile({
      id: 'F_BONUS',
      boardId: 'tier_1',
      name: 'Foothills Clear Bonus',
      description: 'Auto-completes (+5 pts) when all standard tiles on this board are complete.',
      points: 5,
      shape: 'diamond',
      x: 1070,
      y: 960,
      isBonusTile: true,
      autoCompleteOnUnlock: true,
      unlockConditions: [
        { allOf: [{ type: 'all_standard_tiles', boardId: 'tier_1' }] },
      ],
    }),

    // Tier 2: Morytania Depths
    D1: makeTile({
      id: 'D1',
      boardId: 'tier_2',
      name: 'Barrows Armour Piece',
      description: 'Obtain any Barrows armour piece from the chest.',
      points: 5,
      shape: 'hexagon',
      x: 420,
      y: 460,
    }),
    D2: makeTile({
      id: 'D2',
      boardId: 'tier_2',
      name: 'Abyssal Whip',
      description: 'Obtain an Abyssal Whip drop from Abyssal Demons.',
      points: 10,
      shape: 'hexagon',
      x: 980,
      y: 460,
    }),
    D_GATE: makeTile({
      id: 'D_GATE',
      boardId: 'tier_2',
      name: 'Expedition Gate II',
      description: 'Mandatory gate tile to unlock Wilderness Summit (0 pts).',
      points: 0,
      shape: 'circle',
      x: 1560,
      y: 460,
    }),
    D_BONUS: makeTile({
      id: 'D_BONUS',
      boardId: 'tier_2',
      name: 'Depths Clear Bonus',
      description: 'Auto-completes (+5 pts) when all standard tiles on this board are complete.',
      points: 5,
      shape: 'diamond',
      x: 980,
      y: 1020,
      isBonusTile: true,
      autoCompleteOnUnlock: true,
      unlockConditions: [
        { allOf: [{ type: 'all_standard_tiles', boardId: 'tier_2' }] },
      ],
    }),

    // Tier 3: Wilderness Summit
    S1: makeTile({
      id: 'S1',
      boardId: 'tier_3',
      name: 'Dragon Pickaxe',
      description: 'Obtain a Dragon Pickaxe drop.',
      points: 10,
      shape: 'hexagon',
      x: 780,
      y: 560,
    }),
    S_FINISH: makeTile({
      id: 'S_FINISH',
      boardId: 'tier_3',
      name: 'Summit Flag',
      description: 'Mandatory final tile that finishes the expedition race.',
      points: 0,
      shape: 'circle',
      x: 1460,
      y: 560,
    }),
  };

  const raceTileOrder = Object.keys(raceTiles);

  await firestoreBoardPersistence.saveBoard({
    eventId: raceEventId,
    document: {
      config: raceConfig,
      tiles: raceTiles,
      tileOrder: raceTileOrder,
    },
    updatedAt: now,
  });

  // Pre-register and assign the exact same shared persona accounts & team IDs
  const zamCapt = await preRegisterUser({
    discordId: '100000000000000004',
    createdForEventId: raceEventId,
  });
  const zamP1 = await preRegisterUser({
    discordId: '100000000000000005',
    createdForEventId: raceEventId,
  });
  const siteAdminPlayer = await preRegisterUser({
    discordId: '100000000000000001',
    createdForEventId: raceEventId,
  });
  const saraCapt = await preRegisterUser({
    discordId: '100000000000000006',
    createdForEventId: raceEventId,
  });
  const guthCapt = await preRegisterUser({
    discordId: '100000000000000013',
    createdForEventId: raceEventId,
  });

  const crimson = TEAM_COLOR_PALETTE[0].hex;
  const gold = TEAM_COLOR_PALETTE[2].hex;
  const emerald = TEAM_COLOR_PALETTE[4].hex;
  const blue = TEAM_COLOR_PALETTE[6].hex;

  const raceTeams: TeamDefinition[] = [
    {
      id: 'team_zamorak',
      name: 'Order of Zamorak',
      primaryColor: crimson,
      secondaryColor: gold,
      color: crimson,
      captainId: zamCapt.uid,
      captainName: 'ChaosLord',
      iconUrl: null,
      bannerUrl: null,
      members: ['ChaosLord', 'BloodMage', 'Zezima'],
      roster: [
        { uid: zamCapt.uid, discordId: zamCapt.discordId, displayName: 'ChaosLord', avatarUrl: zamCapt.avatarUrl, isCaptain: true, isLegacyAccount: false, hasLoggedIn: zamCapt.hasLoggedIn },
        { uid: zamP1.uid, discordId: zamP1.discordId, displayName: 'BloodMage', avatarUrl: zamP1.avatarUrl, isCaptain: false, isLegacyAccount: false, hasLoggedIn: zamP1.hasLoggedIn },
        { uid: siteAdminPlayer.uid, discordId: siteAdminPlayer.discordId, displayName: 'Zezima', avatarUrl: siteAdminPlayer.avatarUrl, isCaptain: false, isLegacyAccount: false, hasLoggedIn: siteAdminPlayer.hasLoggedIn },
      ],
      votedMvpIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'team_saradomin',
      name: 'Saradomin Knights',
      primaryColor: blue,
      secondaryColor: blue,
      color: blue,
      captainId: saraCapt.uid,
      captainName: 'HolyPaladin',
      iconUrl: null,
      bannerUrl: null,
      members: ['HolyPaladin'],
      roster: [
        { uid: saraCapt.uid, discordId: saraCapt.discordId, displayName: 'HolyPaladin', avatarUrl: saraCapt.avatarUrl, isCaptain: true, isLegacyAccount: false, hasLoggedIn: saraCapt.hasLoggedIn },
      ],
      votedMvpIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'team_guthix',
      name: 'Guthix Druids',
      primaryColor: emerald,
      secondaryColor: gold,
      color: emerald,
      captainId: guthCapt.uid,
      captainName: 'NatureWarden',
      iconUrl: null,
      bannerUrl: null,
      members: ['NatureWarden'],
      roster: [
        { uid: guthCapt.uid, discordId: guthCapt.discordId, displayName: 'NatureWarden', avatarUrl: null, isCaptain: true, isLegacyAccount: false, hasLoggedIn: false },
      ],
      votedMvpIds: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const t of raceTeams) {
    await seedTeam(t, raceEventId);
    for (const r of t.roster) {
      await seedEventMember(raceEventId, {
        uid: r.uid,
        discordId: r.discordId,
        eventId: raceEventId,
        role: 'player',
        teamId: t.id,
        isCaptain: r.isCaptain,
        adminName: r.displayName,
        forceAdminName: false,
        displayName: r.displayName,
        avatarUrl: r.avatarUrl,
        updatedAt: now,
      });
    }
  }

  const makeVerifiedSub = (opts: {
    id: string;
    tileId: string;
    teamId: string;
    teamName: string;
    submitter: UserProfile;
    submitterName: string;
    note: string;
    offsetMs: number;
  }): Submission => ({
    id: opts.id,
    eventId: raceEventId,
    tileId: opts.tileId,
    tileName: raceTiles[opts.tileId]?.name ?? opts.tileId,
    teamId: opts.teamId,
    teamName: opts.teamName,
    submittedBy: {
      uid: opts.submitter.uid,
      discordId: opts.submitter.discordId,
      displayName: opts.submitterName,
    },
    contributingPlayerIds: [opts.submitter.uid],
    contributingPlayers: [opts.submitterName],
    evidence: [{ id: `ev_${opts.id}`, label: 'Screenshot', url: 'https://i.imgur.com/5j2jEla.jpeg' }],
    evidenceUrl: 'https://i.imgur.com/5j2jEla.jpeg',
    notes: opts.note,
    status: 'verified',
    adminFeedback: null,
    reviewedBy: { discordId: eventModPersona.discordId, displayName: eventModPersona.displayName },
    reviewedAt: now - opts.offsetMs + 600000,
    submittedAt: now - opts.offsetMs,
    completedAt: now - opts.offsetMs,
    isArchived: false,
    history: [
      {
        timestamp: now - opts.offsetMs,
        action: 'Create Submission',
        actorId: opts.submitter.uid,
        actorName: opts.submitterName,
        changes: [{ field: 'Status', from: 'N/A', to: 'submitted' }],
      },
      {
        timestamp: now - opts.offsetMs + 600000,
        action: 'Admin: verified',
        actorId: eventModPersona.uid,
        actorName: eventModPersona.displayName,
        changes: [{ field: 'Status', from: 'submitted', to: 'verified' }],
      },
    ],
  });

  const raceSubmissions: Submission[] = [
    // Zamorak: 10 pts verified on tier_1 + F_GATE pending review (1 approval unlocks tier_2 + F_BONUS!)
    makeVerifiedSub({
      id: 'race_sub_zam_f1',
      tileId: 'F1',
      teamId: 'team_zamorak',
      teamName: 'Order of Zamorak',
      submitter: zamCapt,
      submitterName: 'ChaosLord',
      note: 'Goblin mail obtained early.',
      offsetMs: 3600000 * 22,
    }),
    makeVerifiedSub({
      id: 'race_sub_zam_f2',
      tileId: 'F2',
      teamId: 'team_zamorak',
      teamName: 'Order of Zamorak',
      submitter: zamCapt,
      submitterName: 'ChaosLord',
      note: 'Cowhide stack done.',
      offsetMs: 3600000 * 19,
    }),
    makeVerifiedSub({
      id: 'race_sub_zam_f3',
      tileId: 'F3',
      teamId: 'team_zamorak',
      teamName: 'Order of Zamorak',
      submitter: zamCapt,
      submitterName: 'ChaosLord',
      note: 'Mithril scimitar drop verified.',
      offsetMs: 3600000 * 15,
    }),
    {
      id: 'race_sub_zam_gate1',
      eventId: raceEventId,
      tileId: 'F_GATE',
      tileName: raceTiles.F_GATE.name,
      teamId: 'team_zamorak',
      teamName: 'Order of Zamorak',
      submittedBy: {
        uid: zamCapt.uid,
        discordId: zamCapt.discordId,
        displayName: 'ChaosLord',
      },
      contributingPlayerIds: [zamCapt.uid, zamP1.uid],
      contributingPlayers: ['ChaosLord', 'BloodMage'],
      evidence: [{ id: 'ev_gate1', label: 'Gate Proof', url: 'https://i.imgur.com/7JFMvzR.jpeg' }],
      evidenceUrl: 'https://i.imgur.com/7JFMvzR.jpeg',
      notes: 'Ready for mod review — approving unlocks Morytania Depths and Foothills Clear Bonus!',
      status: 'submitted',
      adminFeedback: null,
      reviewedBy: null,
      reviewedAt: null,
      submittedAt: now - 3600000 * 2,
      completedAt: now - 3600000 * 2,
      isArchived: false,
      history: [],
    },

    // Saradomin: locked on tier_1 with a needs_action tile
    makeVerifiedSub({
      id: 'race_sub_sara_f1',
      tileId: 'F1',
      teamId: 'team_saradomin',
      teamName: 'Saradomin Knights',
      submitter: saraCapt,
      submitterName: 'HolyPaladin',
      note: 'First tile complete.',
      offsetMs: 3600000 * 20,
    }),
    {
      id: 'race_sub_sara_f2',
      eventId: raceEventId,
      tileId: 'F2',
      tileName: raceTiles.F2.name,
      teamId: 'team_saradomin',
      teamName: 'Saradomin Knights',
      submittedBy: {
        uid: saraCapt.uid,
        discordId: saraCapt.discordId,
        displayName: 'HolyPaladin',
      },
      contributingPlayerIds: [saraCapt.uid],
      contributingPlayers: ['HolyPaladin'],
      evidence: [{ id: 'ev_sara_f2', label: 'Missing Chatbox', url: 'https://i.imgur.com/5j2jEla.jpeg' }],
      evidenceUrl: 'https://i.imgur.com/5j2jEla.jpeg',
      notes: 'Initial screenshot uploaded.',
      status: 'needs_action',
      adminFeedback: 'Please include full chatbox with event keyword visible.',
      reviewedBy: { discordId: eventModPersona.discordId, displayName: eventModPersona.displayName },
      reviewedAt: now - 3600000 * 3,
      submittedAt: now - 3600000 * 6,
      completedAt: null,
      isArchived: false,
      history: [],
    },

    // Guthix: already on tier_2 leading Standings Only scoreboard
    makeVerifiedSub({
      id: 'race_sub_guth_f1',
      tileId: 'F1',
      teamId: 'team_guthix',
      teamName: 'Guthix Druids',
      submitter: guthCapt,
      submitterName: 'NatureWarden',
      note: 'Goblin mail complete.',
      offsetMs: 3600000 * 36,
    }),
    makeVerifiedSub({
      id: 'race_sub_guth_f2',
      tileId: 'F2',
      teamId: 'team_guthix',
      teamName: 'Guthix Druids',
      submitter: guthCapt,
      submitterName: 'NatureWarden',
      note: 'Cowhide stack complete.',
      offsetMs: 3600000 * 34,
    }),
    makeVerifiedSub({
      id: 'race_sub_guth_f3',
      tileId: 'F3',
      teamId: 'team_guthix',
      teamName: 'Guthix Druids',
      submitter: guthCapt,
      submitterName: 'NatureWarden',
      note: 'Mithril scimitar complete.',
      offsetMs: 3600000 * 31,
    }),
    makeVerifiedSub({
      id: 'race_sub_guth_gate1',
      tileId: 'F_GATE',
      teamId: 'team_guthix',
      teamName: 'Guthix Druids',
      submitter: guthCapt,
      submitterName: 'NatureWarden',
      note: 'Cleared gate I to enter Morytania Depths.',
      offsetMs: 3600000 * 28,
    }),
    makeVerifiedSub({
      id: 'race_sub_guth_d1',
      tileId: 'D1',
      teamId: 'team_guthix',
      teamName: 'Guthix Druids',
      submitter: guthCapt,
      submitterName: 'NatureWarden',
      note: 'Karil top from chest.',
      offsetMs: 3600000 * 10,
    }),
  ];

  await seedSubmissionsBatch(raceEventId, raceSubmissions);

  // Idempotent score adjustment write (core adjustment fields are immutable on update)
  const adjId = 'seed_adj_guthix_daily';
  const adjRef = adjustmentDocRef(raceEventId, adjId);
  const existingAdj = await getDoc(adjRef);
  if (!existingAdj.exists()) {
    const adjustment: ScoreAdjustment = {
      id: adjId,
      eventId: raceEventId,
      teamId: 'team_guthix',
      scope: 'event',
      boardId: null,
      delta: 3,
      reason: 'Daily side-objective bonus',
      actorUid: eventAdminPersona.uid,
      actorName: eventAdminPersona.displayName,
      createdAt: now - 3600000 * 8,
      isRevoked: false,
      revokedAt: null,
      revokedByUid: null,
      revokedByName: null,
      revokeReason: null,
    };
    await setDoc(adjRef, adjustment);
  }

  // Initial teamAccess docs so spoiler-gated unlocks work immediately even before triggers settle
  await setDoc(teamAccessDocRef(raceEventId, 'team_zamorak'), {
    teamId: 'team_zamorak',
    unlockedBoardIds: ['tier_1'],
    manualUnlockedBoardIds: [],
    manualLockedBoardIds: [],
    updatedAt: now,
  });
  await setDoc(teamAccessDocRef(raceEventId, 'team_saradomin'), {
    teamId: 'team_saradomin',
    unlockedBoardIds: ['tier_1'],
    manualUnlockedBoardIds: [],
    manualLockedBoardIds: [],
    updatedAt: now,
  });
  await setDoc(teamAccessDocRef(raceEventId, 'team_guthix'), {
    teamId: 'team_guthix',
    unlockedBoardIds: ['tier_1', 'tier_2'],
    manualUnlockedBoardIds: [],
    manualLockedBoardIds: [],
    updatedAt: now,
  });

  await recalculateAllEventProgress(raceEventId);

  return { seedEventId: raceEventId };
}
