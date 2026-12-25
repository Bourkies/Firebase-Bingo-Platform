import React, { useState } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import {
  DEV_PERSONAS,
  buildDevPersonaSignInPayload,
  type MockPersonaKey,
} from '@/dev/personas';
import { useEventStore } from '@/stores/eventStore';
import { buildDefaultEventConfig } from '@/domain/eventLifecycle';
import { useTeamStore } from '@/stores/teamStore';
import {
  createEvent,
  updateEventLifecycle,
  updateSiteSettings,
  saveBoardAtomically,
  seedSubmissionsBatch,
  saveTeam,
  saveEventMember,
  preRegisterUser,
  recalculateAllEventProgress,
} from '@/services/firestore';
import { type EventRole } from '@/types/user';
import { TEAM_COLOR_PALETTE } from '@/domain/teamColors';
import type { Submission, TeamDefinition, TileDefinition, TileShape } from '@/types';
import { Database, RefreshCw, UserCheck, Sparkles, Check, Calculator, UserPlus } from 'lucide-react';

export const SandboxPage: React.FC = () => {
  const addToast = useUIStore((state) => state.addToast);
  const currentMockKey = useAuthStore((state) => state.mockPersonaKey);
  const userProfile = useAuthStore((state) => state.userProfile);
  const eventMember = useAuthStore((state) => state.eventMember);
  const isMockAuth = useAuthStore((state) => state.isMockAuth);
  const signInAsDevUser = useAuthStore((state) => state.signInAsDevUser);
  const logout = useAuthStore((state) => state.logout);
  const privilegedViewMode = useAuthStore((state) => state.privilegedViewMode);
  const togglePrivilegedViewMode = useAuthStore((state) => state.togglePrivilegedViewMode);

  const eventId = useEventStore((state) => state.eventId);
  const switchEvent = useEventStore((state) => state.switchEvent);
  const teams = useTeamStore((state) => state.teams);

  const [isSeeding, setIsSeeding] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);

  // Quick Custom Account
  const [newDiscordId, setNewDiscordId] = useState('100000000000000099');
  const [newName, setNewName] = useState('DevTester99');
  const [newSiteAdmin, setNewSiteAdmin] = useState(false);
  const [newRole, setNewRole] = useState<EventRole>('player');
  const [newTeamId, setNewTeamId] = useState('');

  if (!import.meta.env.DEV) {
    return null;
  }

  const handleSeedDatabase = async () => {
    setIsSeeding(true);
    try {
      const seedEventId = 'event_2026_test';
      const archivedEventId = 'event_2025_archive';
      const draftEventId = 'event_2027_draft';
      const now = Date.now();

      // Step 1: Sign in as Site Admin to create events and assign explicit event staff
      if (!userProfile?.isSiteAdmin) {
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
      await saveEventMember(seedEventId, {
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

      await saveBoardAtomically({
        eventId: seedEventId,
        document: {
          config: seedConfig,
          tiles: seededTiles,
          tileOrder: seededOrder,
        },
        updatedAt: now,
      });

      // Seed 7 real Discord users (including 2 pre-registered hasLoggedIn: false users!)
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
        await saveTeam(t, seedEventId);
        for (const r of t.roster) {
          await saveEventMember(seedEventId, {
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

      // Seed realistic submissions across all 4 statuses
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
      switchEvent(seedEventId);

      addToast({
        type: 'success',
        title: 'Seed Complete!',
        message: 'Created Active 2026, Archived 2025, and Draft 2027 events with decoupled Site Admin & Event Admin roles.',
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Seeder Error',
        message: err?.message || 'Make sure Firebase Emulators (Auth, Firestore, Functions) are running.',
      });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleRecalculate = async () => {
    setIsRecalculating(true);
    try {
      await recalculateAllEventProgress(eventId);
      addToast({
        type: 'success',
        title: 'Recalculated',
        message: `Rebuilt all team progress for [${eventId}].`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Error', message: err?.message });
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const p = await signInAsDevUser(
        {
          discordId: newDiscordId.trim(),
          discordDisplayName: newName.trim() || `User_${newDiscordId.slice(-4)}`,
          isSiteAdmin: newSiteAdmin,
          simulateDiscordLogin: true,
          eventId,
          eventRole: newRole,
          teamId: newTeamId || null,
          forceUpdateMember: true,
        },
        null
      );
      addToast({ type: 'success', title: 'Account Ready', message: `Signed in as ${p.displayName}` });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Failed', message: err?.message });
    }
  };

  const activeDisplayName = eventMember?.displayName || userProfile?.displayName || 'Anonymous';

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>Developer Sandbox & Emulator Tools</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
          Real Firebase Auth Emulator persona switching, 1-click Firestore seeder, and progress recalculation.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
        {/* Real Emulator Seeder */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ padding: '0.5rem', background: 'var(--accent-glow)', borderRadius: 'var(--radius-sm)' }}>
              <Database size={20} color="var(--accent-primary)" />
            </div>
            <div>
              <h2 style={{ fontSize: '1.05rem', margin: 0 }}>1-Click Emulator Seeder</h2>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Populates real Firestore & Auth Emulator data
              </div>
            </div>
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: 0 }}>
            Creates <code>event_2026_test</code> with 16 polygon tiles, DNF prerequisites, 4 teams, 8 Discord accounts (including 2 pre-join stubs), and submissions in every status.
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: 'auto' }}>
            <button onClick={handleSeedDatabase} disabled={isSeeding} className="btn btn-primary" style={{ flex: 1 }}>
              <RefreshCw size={15} />
              <span>{isSeeding ? 'Seeding Firestore...' : 'Seed Full Test Event'}</span>
            </button>
            <button onClick={handleRecalculate} disabled={isRecalculating} className="btn btn-secondary">
              <Calculator size={15} />
              <span>Recalculate</span>
            </button>
          </div>
        </div>

        {/* Active Auth & Name Hierarchy Inspector */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.85rem' }}>
            <div style={{ padding: '0.5rem', background: 'rgba(16, 185, 129, 0.15)', borderRadius: 'var(--radius-sm)' }}>
              <UserCheck size={20} color="var(--success)" />
            </div>
            <div>
              <h2 style={{ fontSize: '1.05rem', margin: 0 }}>Active Auth Session</h2>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Real Firebase Auth Emulator state</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.84rem', marginBottom: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Mode:</span>
              <strong style={{ color: isMockAuth ? '#f59e0b' : 'var(--text-primary)' }}>
                {userProfile ? 'Firebase Auth Active' : 'Spectator (Signed Out)'}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Effective Name:</span>
              <span>
                {activeDisplayName}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Site Admin:</span>
              <span>{userProfile?.isSiteAdmin ? 'Yes' : 'No'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Event ({eventId}):</span>
              <span>
                {eventMember?.role || 'none'} • Team: {eventMember?.teamId || 'none'} {eventMember?.isCaptain ? '(Captain)' : ''}
              </span>
            </div>
          </div>

          {userProfile && (
            <button onClick={togglePrivilegedViewMode} className="btn btn-secondary" style={{ width: '100%', fontSize: '0.8rem' }}>
              Toggle View Mode (Current: {privilegedViewMode})
            </button>
          )}
        </div>

        {/* Quick Custom Dev Account Creator */}
        <form onSubmit={handleCreateCustom} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <UserPlus size={18} color="var(--accent-primary)" />
            <span>Create Test User</span>
          </h2>
          <input
            type="text"
            className="input"
            placeholder="Discord Snowflake"
            value={newDiscordId}
            onChange={(e) => setNewDiscordId(e.target.value)}
          />
          <input
            type="text"
            className="input"
            placeholder="Display Name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <select className="input" value={newRole} onChange={(e) => setNewRole(e.target.value as EventRole)}>
              <option value="player">Player</option>
              <option value="event_mod">Event Mod</option>
              <option value="event_admin">Event Admin</option>
            </select>
            <select className="input" value={newTeamId} onChange={(e) => setNewTeamId(e.target.value)}>
              <option value="">No Team</option>
              {Object.values(teams).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
            <input type="checkbox" checked={newSiteAdmin} onChange={(e) => setNewSiteAdmin(e.target.checked)} />
            <span>Grant Site Admin</span>
          </label>
          <button type="submit" className="btn btn-primary" style={{ marginTop: 'auto' }}>
            Create & Sign In
          </button>
        </form>
      </div>

      {/* Preset Personas Grid */}
      <div style={{ marginTop: '1.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <Sparkles size={18} color="var(--accent-primary)" />
          <h2 style={{ fontSize: '1.15rem', margin: 0 }}>Instant Emulator Persona Switcher</h2>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.85rem' }}>
          {(Object.keys(DEV_PERSONAS) as MockPersonaKey[]).map((key) => {
            const persona = DEV_PERSONAS[key];
            const isSelected =
              (key === 'spectator' && !userProfile) ||
              (persona.profile && userProfile?.uid === persona.profile.uid) ||
              currentMockKey === key;

            return (
              <button
                key={key}
                type="button"
                onClick={async () => {
                  try {
                    if (key === 'spectator') {
                      await logout();
                    } else {
                      await signInAsDevUser(buildDevPersonaSignInPayload(key, eventId), key);
                    }
                    addToast({
                      type: 'success',
                      title: 'Dev Persona Switched',
                      message: `Signed into emulator as ${persona.label}.`,
                    });
                  } catch (err: any) {
                    addToast({ type: 'error', title: 'Sign-In Failed', message: err?.message });
                  }
                }}
                className="card"
                style={{
                  padding: '1rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  border: isSelected ? '1.5px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
                  background: isSelected ? 'rgba(0, 210, 255, 0.1)' : 'var(--bg-surface)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.2rem' }}>{persona.label}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{persona.roleSummary}</div>
                </div>
                {isSelected && <Check size={18} color="var(--accent-primary)" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
