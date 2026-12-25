import { setDoc, type WriteBatch } from 'firebase/firestore';
import {
  eventMemberDocRef,
  submissionDocRef,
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
  EventMember,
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
  await setDoc(
    teamDocRef(eventId, team.id),
    {
      ...team,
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

export async function seedFullTestDatabase({
  isCurrentUserSiteAdmin,
  signInAsDevUser,
}: SeedFullTestDatabaseParams): Promise<{ seedEventId: string }> {
  assertDevMode();

  const seedEventId = 'event_2026_test';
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
      submittedBy: { uid: zamCapt.uid, discordId: zamCapt.discordId, displayName: zamCapt.displayName },
      contributingPlayerIds: [zamCapt.uid, zamP1.uid],
      contributingPlayers: [zamCapt.displayName, zamP1.displayName],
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
          actorName: zamCapt.displayName,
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
      submittedBy: { uid: zamP1.uid, discordId: zamP1.discordId, displayName: zamP1.displayName },
      contributingPlayerIds: [zamP1.uid],
      contributingPlayers: [zamP1.displayName],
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
      submittedBy: { uid: zamCapt.uid, discordId: zamCapt.discordId, displayName: zamCapt.displayName },
      contributingPlayerIds: [zamCapt.uid],
      contributingPlayers: [zamCapt.displayName],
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
      submittedBy: { uid: saraCapt.uid, discordId: saraCapt.discordId, displayName: saraCapt.displayName },
      contributingPlayerIds: [saraCapt.uid],
      contributingPlayers: [saraCapt.displayName],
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
      submittedBy: { uid: saraCapt.uid, discordId: saraCapt.discordId, displayName: saraCapt.displayName },
      contributingPlayerIds: [saraCapt.uid],
      contributingPlayers: [saraCapt.displayName],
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
      submittedBy: { uid: guthCapt.uid, discordId: guthCapt.discordId, displayName: guthCapt.displayName },
      contributingPlayerIds: [guthCapt.uid],
      contributingPlayers: [guthCapt.displayName],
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
