import { describe, expect, it } from 'vitest';
import {
  BoardEditorValidationError,
  getBoardCanvasMeta,
  type BoardDocument,
} from '../src/domain/boardEditor';
import {
  buildCheckpointFilename,
  buildCheckpointImportSummary,
  buildEventCheckpoint,
  createInMemoryCheckpointPersistence,
  executeCheckpointImport,
  formatCheckpointExportSummary,
  parseEventCheckpoint,
  planCheckpointImport,
  resolveCheckpointReadRequirements,
  serializeEventCheckpoint,
  type CheckpointImportActor,
} from '../src/domain/eventCheckpoint';
import { buildDefaultEventConfig } from '../src/domain/eventLifecycle';
import type {
  EventMember,
  ScoreAdjustment,
  Submission,
  TeamDefinition,
  TileDefinition,
} from '../src/types';

const ADMIN_UID = 'discord_11111111111111111';
const MOD_UID = 'discord_22222222222222222';
const PLAYER_UID = 'discord_33333333333333333';
const NEW_DISCORD_UID = 'discord_44444444444444444';
const LEGACY_UID = 'legacy_old_timer';

const SITE_ADMIN_ACTOR: CheckpointImportActor = {
  uid: ADMIN_UID,
  discordId: '11111111111111111',
  displayName: 'SiteBoss',
  isSiteAdmin: true,
};

const EVENT_ADMIN_ACTOR: CheckpointImportActor = {
  uid: ADMIN_UID,
  discordId: '11111111111111111',
  displayName: 'EventBoss',
  isSiteAdmin: false,
};

function makeTile(id: string, overrides: Partial<TileDefinition> = {}): TileDefinition {
  return {
    id,
    docId: id,
    name: `Tile ${id}`,
    description: `Description for ${id}`,
    points: 5,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 100, y: 120, width: 240, height: 220 },
    rotation: 0,
    prerequisites: [],
    overrides: null,
    iconUrl: null,
    iconStamp: null,
    wikiUrl: null,
    tier: 'medium',
    category: 'bossing',
    isCensored: false,
    customStyles: null,
    boardId: 'board_1',
    ...overrides,
  };
}

function makeTeam(id: string, overrides: Partial<TeamDefinition> = {}): TeamDefinition {
  return {
    id,
    name: `Team ${id}`,
    primaryColor: '#ef4444',
    secondaryColor: '#f59e0b',
    color: '#ef4444',
    captainId: null,
    captainName: null,
    iconUrl: null,
    bannerUrl: null,
    iconCrop: null,
    bannerCrop: null,
    members: [],
    roster: [],
    votedMvpIds: [],
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeMember(
  uid: string,
  eventId: string,
  overrides: Partial<EventMember> = {}
): EventMember {
  const isLegacy = uid.startsWith('legacy_');
  const discordId = isLegacy ? uid : uid.replace(/^discord_/, '');
  return {
    uid,
    discordId,
    eventId,
    role: 'player',
    teamId: null,
    isCaptain: false,
    adminName: null,
    forceAdminName: false,
    displayName: uid,
    avatarUrl: null,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeSubmission(
  id: string,
  eventId: string,
  teamId: string,
  tileId: string,
  overrides: Partial<Submission> = {}
): Submission {
  return {
    id,
    eventId,
    tileId,
    tileName: `Tile ${tileId}`,
    teamId,
    teamName: `Team ${teamId}`,
    submittedBy: {
      uid: PLAYER_UID,
      discordId: '33333333333333333',
      displayName: 'PlayerOne',
      avatarUrl: null,
    },
    contributingPlayerIds: [PLAYER_UID],
    contributingPlayers: ['PlayerOne'],
    evidence: [{ id: 'ev_1', label: 'Screenshot', url: 'https://i.imgur.com/test.png' }],
    evidenceUrl: 'https://i.imgur.com/test.png',
    notes: 'Clean kill',
    status: 'verified',
    adminFeedback: null,
    reviewedBy: {
      uid: MOD_UID,
      discordId: '22222222222222222',
      displayName: 'ModOne',
    },
    reviewedAt: 5000,
    submittedAt: 4000,
    completedAt: 4500,
    isArchived: false,
    history: [
      {
        timestamp: 4000,
        action: 'submitted',
        actorId: '33333333333333333',
        actorName: 'PlayerOne',
        notes: null,
        changes: [],
      },
    ],
    ...overrides,
  };
}

function makeAdjustment(
  id: string,
  eventId: string,
  teamId: string,
  overrides: Partial<ScoreAdjustment> = {}
): ScoreAdjustment {
  return {
    id,
    eventId,
    teamId,
    scope: 'event',
    boardId: null,
    delta: 5,
    reason: 'Event bonus',
    actorUid: ADMIN_UID,
    actorName: 'EventBoss',
    createdAt: 6000,
    isRevoked: false,
    revokedAt: null,
    revokedByUid: null,
    revokedByName: null,
    revokeReason: null,
    ...overrides,
  };
}

function buildEmptyDoc(eventId: string): BoardDocument {
  return {
    config: buildDefaultEventConfig({ id: eventId, createdAt: 999 }),
    tiles: {},
    tileOrder: [],
  };
}

describe('v2.1 Event Checkpoint Export & Import', () => {
  it('round-trips a full multi-board v2.1 checkpoint losslessly across all 5 sections', async () => {
    const srcEventId = 'evt_src';
    const dstEventId = 'evt_dst';
    const persistence = createInMemoryCheckpointPersistence({
      [srcEventId]: 'archived',
      [dstEventId]: 'draft',
    });

    const sourceDoc: BoardDocument = {
      config: buildDefaultEventConfig({
        id: srcEventId,
        pageTitle: 'Gielinor Grand Race 2026',
        boardTitle: 'Stage 1',
        organizationName: 'AU OSRS',
        description: 'Multi-board race event',
        rulesUrl: 'https://docs.google.com/document/d/abc/edit',
        rulesLabel: 'Event Rules',
        showRulesWhenCensored: true,
        recapUrl: 'https://docs.google.com/presentation/d/xyz/edit',
        recapLabel: 'Recap Deck',
        recapVisibility: 'always',
        boardVisibility: 'members_only',
        visibilityConfig: {
          showRivalStage: false,
          showRivalScores: true,
          showProgressChart: false,
          showActivityFeed: true,
          showActivityContributors: false,
          maskLockedBoardActivity: true,
          standingsScope: 'top_3',
        },
        coverImageUrl: 'https://example.com/cover.png',
        censoredBoardImageUrl: 'https://example.com/censored.png',
        boardImageUrl: 'https://example.com/b1.png',
        boardImageLowResUrl: 'https://example.com/b1_low.png',
        scoringMode: 'board_race',
        useTilePoints: true,
        scoreboardVisibility: 'members_only',
        captainOnlySubmissions: true,
        evidenceLinkPolicy: {
          allowAny: false,
          allowDiscord: true,
          discordRestrictGuilds: true,
          discordGuildIds: ['1292097775319908364', '2222222222222222222'],
          allowImages: true,
          imageScope: 'trusted',
          imageHosts: ['discord_cdn', 'imgur', 'postimg'],
          allowGalleries: true,
          allowClips: true,
          clipHosts: ['medal', 'kick', 'youtube'],
          allowCustomDomains: true,
          customDomains: ['wiseoldman.net'],
        },
        boardUnlockOnVerifiedOnly: true,
        rankingConfig: {
          preset: 'board_race',
          slots: [{ metric: 'board_progression', label: '1st Place', tieBreakers: ['earliest_time'] }],
          remainingRule: { metric: 'total_points' },
          progressionTiers: [{ id: 'tier_1', label: 'Tier 1', tileIds: ['t2'] }],
          showBoardPoints: true,
          showTotalPoints: false,
        },
        boards: [
          {
            id: 'board_1',
            order: 0,
            title: 'Stage 1',
            hideTitleUntilUnlocked: false,
            coverImageUrl: 'https://example.com/s1_cover.png',
            censoredBoardImageUrl: null,
            unlockConditions: [],
          },
          {
            id: 'board_2',
            order: 1,
            title: 'Stage 2',
            hideTitleUntilUnlocked: true,
            coverImageUrl: null,
            censoredBoardImageUrl: 'https://example.com/s2_censored.png',
            unlockConditions: [{ allOf: [{ type: 'board_points', boardIds: ['board_1'], minPoints: 5 }] }],
          },
        ],
        raceFinishConditions: [{ allOf: [{ type: 'tile', tileId: 't2' }] }],
        themeOverrides: { '--accent-primary': '#f59e0b' },
        statusStyles: {
          verified: {
            color: '#10b981',
            opacity: 0.45,
            borderColor: '#059669',
            borderWidth: 3,
            hoverBorderColor: '#34d399',
            hoverBorderWidth: 5,
            stampImageUrl: 'https://example.com/check.png',
            stampScale: 1.1,
            stampRotation: 0,
            stampPosition: 'center',
            useStampByDefault: true,
            shape: 'hexagon',
          },
        },
        createdAt: 1000,
      }),
      tiles: {
        t1: makeTile('t1', {
          boardId: 'board_1',
          points: 5,
          iconStamp: {
            frame: 'darkcircle',
            shadow: true,
            layers: [
              {
                url: 'https://oldschool.runescape.wiki/images/Zulrah.png',
                label: 'Zulrah',
                x: 50,
                y: 48,
                scale: 0.85,
                rotation: 5,
                flipX: true,
                opacity: 0.95,
              },
            ],
          },
        }),
        t2: makeTile('t2', {
          boardId: 'board_2',
          points: 10,
          isBonusTile: true,
          autoCompleteOnUnlock: true,
          prerequisites: [['t1']],
          unlockConditions: [{ allOf: [{ type: 'tile', tileId: 't1' }] }],
        }),
      },
      tileOrder: ['t1', 't2'],
      boardMetaById: {
        board_1: {
          boardImageUrl: 'https://example.com/b1.png',
          boardImageLowResUrl: 'https://example.com/b1_low.png',
          canvasBackgroundColor: '#111827',
          virtualWidth: 3000,
          virtualHeight: 2000,
        },
        board_2: {
          boardImageUrl: 'https://example.com/b2.png',
          boardImageLowResUrl: 'https://example.com/b2_low.png',
          canvasBackgroundColor: '#1e1b4b',
          virtualWidth: 3200,
          virtualHeight: 1800,
        },
      },
    };

    persistence.store.boardDocs[srcEventId] = {
      board_1: {
        id: 'board_1',
        eventId: srcEventId,
        order: 0,
        title: 'Stage 1',
        boardImageUrl: 'https://example.com/b1.png',
        boardImageLowResUrl: 'https://example.com/b1_low.png',
        canvasBackgroundColor: '#111827',
        virtualWidth: 3000,
        virtualHeight: 2000,
        tiles: { t1: sourceDoc.tiles.t1 },
        tileOrder: ['t1'],
        version: 3,
        updatedAt: 2000,
      },
      board_2: {
        id: 'board_2',
        eventId: srcEventId,
        order: 1,
        title: 'Stage 2',
        boardImageUrl: 'https://example.com/b2.png',
        boardImageLowResUrl: 'https://example.com/b2_low.png',
        canvasBackgroundColor: '#1e1b4b',
        virtualWidth: 3200,
        virtualHeight: 1800,
        tiles: { t2: sourceDoc.tiles.t2 },
        tileOrder: ['t2'],
        version: 3,
        updatedAt: 2000,
      },
    };

    persistence.store.teams[srcEventId] = {
      zammy: makeTeam('zammy', {
        name: 'Zamorak',
        primaryColor: '#dc2626',
        secondaryColor: '#f59e0b',
        iconUrl: 'https://example.com/z_icon.png',
        iconExpression: 'cool',
        bannerUrl: 'https://example.com/z_banner.png',
        iconCrop: { x: 40, y: 55, zoom: 1.4 },
        bannerCrop: { x: 50, y: 30, zoom: 1.2, wideX: 52, wideY: 45 },
        votedMvpIds: [PLAYER_UID],
        createdAt: 1500,
      }),
    };

    persistence.store.members[srcEventId] = {
      [ADMIN_UID]: makeMember(ADMIN_UID, srcEventId, {
        role: 'event_admin',
        displayName: 'EventBoss',
        adminName: 'Boss',
        forceAdminName: true,
      }),
      [PLAYER_UID]: makeMember(PLAYER_UID, srcEventId, {
        role: 'player',
        teamId: 'zammy',
        isCaptain: true,
        displayName: 'PlayerOne',
      }),
      [LEGACY_UID]: makeMember(LEGACY_UID, srcEventId, {
        role: 'player',
        teamId: 'zammy',
        displayName: 'OldTimer',
        adminName: 'OldTimer',
        forceAdminName: true,
      }),
    };

    persistence.store.users[LEGACY_UID] = {
      uid: LEGACY_UID,
      discordId: LEGACY_UID,
      isLegacyAccount: true,
      hasLoggedIn: false,
      isSiteAdmin: false,
      discordUsername: null,
      discordDisplayName: null,
      discordGuildProfiles: {},
      username: '',
      displayName: 'OldTimer',
      avatarUrl: null,
      privilegedViewMode: 'competitor',
      createdForEventId: srcEventId,
      createdAt: 1000,
      updatedAt: 1000,
    };

    persistence.store.submissions[srcEventId] = {
      sub_1: makeSubmission('sub_1', srcEventId, 'zammy', 't1', {
        contributingPlayerIds: [PLAYER_UID, LEGACY_UID],
        contributingPlayers: ['PlayerOne', 'OldTimer'],
      }),
      sub_arch: makeSubmission('sub_arch', srcEventId, 'zammy', 't1', {
        isArchived: true,
        status: 'needs_action',
        adminFeedback: 'Retake crop',
      }),
    };

    persistence.store.adjustments[srcEventId] = {
      adj_active: makeAdjustment('adj_active', srcEventId, 'zammy', {
        scope: 'board',
        boardId: 'board_1',
        delta: 3,
        reason: 'Bounty bonus',
      }),
      adj_revoked: makeAdjustment('adj_revoked', srcEventId, 'zammy', {
        delta: -2,
        reason: 'Mistake penalty',
        isRevoked: true,
        revokedAt: 7000,
        revokedByUid: ADMIN_UID,
        revokedByName: 'EventBoss',
        revokeReason: 'Reversed after review',
      }),
    };

    persistence.store.teamAccess[srcEventId] = {
      zammy: {
        teamId: 'zammy',
        unlockedBoardIds: ['board_1', 'board_2'],
        manualUnlockedBoardIds: ['board_2'],
        manualLockedBoardIds: [],
        updatedAt: 8000,
      },
    };

    // Export works even though srcEventId is 'archived'
    const snapshot = await persistence.readEventSnapshot(srcEventId, [
      'config',
      'boards',
      'teams',
      'members',
      'progress',
    ]);
    const exported = buildEventCheckpoint({
      eventId: srcEventId,
      document: sourceDoc,
      sections: ['config', 'boards', 'teams', 'members', 'progress'],
      snapshot,
      now: Date.UTC(2026, 11, 27),
    });

    const filename = buildCheckpointFilename(
      exported.sourceEventTitle,
      exported.sections,
      exported.exportedAt
    );
    expect(filename).toBe('gielinor_grand_race_2026_checkpoint_2026-12-27_v2.1.json');

    const json = serializeEventCheckpoint(exported);
    const parsed = parseEventCheckpoint(json);

    expect(parsed.formatVersion).toBe('2.1');
    expect(parsed.availableSections).toEqual(['config', 'boards', 'teams', 'members', 'progress']);
    expect(parsed.counts.boardCount).toBe(2);
    expect(parsed.counts.tileCount).toBe(2);
    expect(parsed.counts.teamCount).toBe(1);
    expect(parsed.counts.memberCount).toBe(3);
    expect(parsed.counts.legacyUserCount).toBe(1);
    expect(parsed.counts.submissionCount).toBe(2);
    expect(parsed.counts.activeAdjustmentCount).toBe(1);
    expect(parsed.counts.revokedAdjustmentCount).toBe(1);
    expect(parsed.counts.overrideCount).toBe(1);

    // Import into a brand new draft event
    const result = await executeCheckpointImport({
      eventId: dstEventId,
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc(dstEventId),
      checkpoint: parsed,
      sections: parsed.availableSections,
      mode: 'replace',
      includeStaffRoles: true,
      actor: SITE_ADMIN_ACTOR,
      isOnline: true,
      persistence,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const dstBoard = persistence.store.boards[dstEventId];
    expect(dstBoard.config.id).toBe(dstEventId);
    expect(dstBoard.config.pageTitle).toBe('Gielinor Grand Race 2026');
    expect(dstBoard.config.rulesUrl).toBe('https://docs.google.com/document/d/abc/edit');
    expect(dstBoard.config.recapUrl).toBe('https://docs.google.com/presentation/d/xyz/edit');
    expect(dstBoard.config.recapLabel).toBe('Recap Deck');
    expect(dstBoard.config.recapVisibility).toBe('always');
    expect(dstBoard.config.boardVisibility).toBe('members_only');
    expect(dstBoard.config.visibilityConfig).toEqual({
      showRivalStage: false,
      showRivalScores: true,
      showProgressChart: false,
      showActivityFeed: true,
      showActivityContributors: false,
      maskLockedBoardActivity: true,
      standingsScope: 'top_3',
    });
    expect(dstBoard.config.evidenceLinkPolicy).toEqual({
      allowAny: false,
      allowDiscord: true,
      discordRestrictGuilds: true,
      discordGuildIds: ['1292097775319908364', '2222222222222222222'],
      allowImages: true,
      imageScope: 'trusted',
      imageHosts: ['discord_cdn', 'imgur', 'postimg'],
      allowGalleries: true,
      allowClips: true,
      clipHosts: ['medal', 'kick', 'youtube'],
      allowCustomDomains: true,
      customDomains: ['wiseoldman.net'],
    });
    expect(dstBoard.config.rankingConfig?.showTotalPoints).toBe(false);
    expect(dstBoard.config.themeOverrides?.['--accent-primary']).toBe('#f59e0b');
    expect(dstBoard.boardMetaById?.board_2?.boardImageUrl).toBe('https://example.com/b2.png');
    expect(dstBoard.boardMetaById?.board_2?.canvasBackgroundColor).toBe('#1e1b4b');
    expect(dstBoard.boardMetaById?.board_2?.virtualWidth).toBe(3200);
    expect(dstBoard.tiles.t1.iconStamp?.layers[0].flipX).toBe(true);
    expect(dstBoard.tiles.t2.isBonusTile).toBe(true);
    expect(dstBoard.tiles.t2.autoCompleteOnUnlock).toBe(true);

    const dstTeam = persistence.store.teams[dstEventId].zammy;
    expect(dstTeam.iconExpression).toBe('cool');
    expect(dstTeam.iconCrop).toEqual({ x: 40, y: 55, zoom: 1.4 });
    expect(dstTeam.bannerCrop).toEqual({ x: 50, y: 30, zoom: 1.2, wideX: 52, wideY: 45 });
    expect(dstTeam.votedMvpIds).toEqual([PLAYER_UID]);
    expect(dstTeam.captainId).toBe(PLAYER_UID);
    expect(dstTeam.roster).toHaveLength(2);

    const dstAdjRevoked = persistence.store.adjustments[dstEventId].adj_revoked;
    expect(dstAdjRevoked.isRevoked).toBe(true);
    expect(dstAdjRevoked.revokeReason).toBe('Reversed after review');
    expect(persistence.store.adjustments[dstEventId].adj_active.delta).toBe(3);

    expect(persistence.store.teamAccess[dstEventId].zammy.manualUnlockedBoardIds).toEqual([
      'board_2',
    ]);
    expect(persistence.store.submissions[dstEventId].sub_arch.isArchived).toBe(true);
    expect(persistence.store.submissions[dstEventId].sub_1.eventId).toBe(dstEventId);
    expect(persistence.store.recalculateCount).toBe(1);
    // Score: t1 (5) + t2 autoCompleteOnUnlock bonus (10) + adj_active (3) = 18 (adj_revoked excluded!)
    expect(persistence.store.teamProgress[dstEventId].zammy.totalScore).toBe(18);
  });

  it('parses frozen v2.0 board JSON and minimal v2.1 checkpoint fixtures cleanly', () => {
    const frozenV20 = JSON.stringify({
      config: {
        id: 'old_v20',
        pageTitle: 'Legacy v2.0 Board',
        boardTitle: 'Main',
        organizationName: 'Clan',
        boardImageUrl: 'https://example.com/v20.png',
        virtualWidth: 3000,
        virtualHeight: 2000,
      },
      tiles: {
        A1: {
          id: 'A1',
          docId: 'A1',
          name: 'Fire Cape',
          description: 'Defeat Jad',
          points: 2,
          shape: 'rectangle',
          polygonPoints: [],
          bounds: { x: 50, y: 50, width: 150, height: 150 },
          rotation: 0,
          prerequisites: [],
        },
      },
      tileOrder: ['A1'],
    });

    const parsed20 = parseEventCheckpoint(frozenV20);
    expect(parsed20.formatVersion).toBe('2.0');
    expect(parsed20.availableSections).toEqual(['config', 'boards']);
    expect(parsed20.counts.tileCount).toBe(1);

    const frozenV21Minimal = JSON.stringify({
      format: 'bingo-platform-export',
      exportVersion: '2.1',
      exportedAt: 1700000000000,
      sourceEventId: 'frozen_21',
      sourceEventTitle: 'Frozen 2.1',
      sections: ['teams', 'members'],
      teams: [{ id: 'alpha', name: 'Alpha' }],
      members: [{ uid: PLAYER_UID, discordId: '33333333333333333', eventId: 'frozen_21', teamId: 'alpha' }],
    });

    const parsed21 = parseEventCheckpoint(frozenV21Minimal);
    expect(parsed21.formatVersion).toBe('2.1');
    expect(parsed21.availableSections).toEqual(['teams', 'members']);
    expect(parsed21.teams?.[0].votedMvpIds).toEqual([]);
  });

  it('rejects Legacy 1.0 CSV and array JSON imports with a clear error', () => {
    expect(() => parseEventCheckpoint('TileID,Name,Points\nA1,Test,2')).toThrow(
      BoardEditorValidationError
    );
    expect(() => parseEventCheckpoint('[{"Team":"A","id":"T1"}]')).toThrow(
      BoardEditorValidationError
    );
    expect(() => parseEventCheckpoint('')).toThrow(BoardEditorValidationError);
  });

  it('restores config onto fresh defaults so stale post-checkpoint fields do not linger', () => {
    const currentDoc: BoardDocument = {
      config: buildDefaultEventConfig({
        id: 'evt_cfg',
        pageTitle: 'Newer Title',
        themeOverrides: { '--accent-primary': '#ef4444' },
        rulesUrl: 'https://example.com/newer-rules',
        scoringMode: 'board_race',
      }),
      tiles: {},
      tileOrder: [],
    };

    const checkpoint = parseEventCheckpoint(
      JSON.stringify({
        config: {
          pageTitle: 'Older Checkpoint',
          boardTitle: 'Main',
          organizationName: 'Clan',
        },
      })
    );

    const plan = planCheckpointImport({
      eventId: 'evt_cfg',
      eventStatus: 'draft',
      currentDocument: currentDoc,
      existingTarget: {
        teams: [],
        members: [],
        submissions: [],
        adjustments: [],
        teamAccessDocs: [],
        existingUserUids: new Set(),
      },
      checkpoint,
      options: {
        sections: ['config'],
        mode: 'merge',
        includeStaffRoles: false,
        actor: EVENT_ADMIN_ACTOR,
      },
    });

    expect(plan.nextBoardDocument?.config.pageTitle).toBe('Older Checkpoint');
    expect(plan.nextBoardDocument?.config.themeOverrides).toBeNull();
    expect(plan.nextBoardDocument?.config.rulesUrl).toBeNull();
    expect(plan.nextBoardDocument?.config.scoringMode).toBeUndefined();
    expect(plan.shouldRecalculateProgress).toBe(true);
  });

  it('handles Teams-only shell imports, Teams Replace orphan unassignment, and createdAt preservation', async () => {
    const persistence = createInMemoryCheckpointPersistence({ evt: 'draft' });
    persistence.store.teams.evt = {
      keep: makeTeam('keep', { name: 'Old Keep', createdAt: 111 }),
      extra: makeTeam('extra', { name: 'Extra Team', createdAt: 222 }),
    };
    persistence.store.members.evt = {
      [PLAYER_UID]: makeMember(PLAYER_UID, 'evt', {
        teamId: 'extra',
        isCaptain: true,
        displayName: 'PlayerOne',
      }),
    };
    persistence.store.teamProgress.evt = {
      extra: {
        teamId: 'extra',
        tileStates: {},
        totalScore: 5,
        completedTileCount: 1,
        lastSubmissionTime: null,
        lastVerificationTime: null,
        lastCompletionTime: null,
        tieBreakers: {
          totalCompletionTimeMs: 0,
          hardTilesCompleted: 0,
          mvpPlayerId: null,
          firstToFinalTileTime: null,
        },
        updatedAt: 500,
      },
    };

    const checkpoint = parseEventCheckpoint(
      JSON.stringify({
        format: 'bingo-platform-export',
        exportVersion: '2.1',
        sections: ['teams'],
        teams: [
          makeTeam('keep', {
            name: 'Updated Keep',
            createdAt: 999999,
            captainId: 'discord_99999999999999999',
            captainName: 'Ghost',
            members: ['Ghost'],
            votedMvpIds: ['discord_99999999999999999'],
          }),
          makeTeam('brand_new', {
            name: 'Brand New',
            captainId: 'discord_88888888888888888',
            members: ['Ghost2'],
          }),
        ],
      })
    );

    const res = await executeCheckpointImport({
      eventId: 'evt',
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc('evt'),
      checkpoint,
      sections: ['teams'],
      mode: 'replace',
      includeStaffRoles: false,
      actor: EVENT_ADMIN_ACTOR,
      isOnline: true,
      persistence,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // createdAt preserved on existing team, ghost roster stripped
    expect(persistence.store.teams.evt.keep.createdAt).toBe(111);
    expect(persistence.store.teams.evt.keep.name).toBe('Updated Keep');
    expect(persistence.store.teams.evt.keep.roster).toEqual([]);
    expect(persistence.store.teams.evt.keep.captainId).toBeNull();
    expect(persistence.store.teams.evt.keep.votedMvpIds).toEqual([]);
    expect(persistence.store.teams.evt.brand_new.roster).toEqual([]);
    // extra team deleted along with its progress cache
    expect(persistence.store.teams.evt.extra).toBeUndefined();
    expect(persistence.store.teamProgress.evt.extra).toBeUndefined();
    // orphaned member cleared cleanly
    expect(persistence.store.members.evt[PLAYER_UID].teamId).toBeNull();
    expect(persistence.store.members.evt[PLAYER_UID].isCaptain).toBe(false);
    expect(res.warnings.some((w) => w.code === 'orphaned_member_cleared')).toBe(true);
  });

  it('enforces self-lockout guard, includeStaffRoles toggle, and Members-only roster rebuild', () => {
    const checkpoint = parseEventCheckpoint(
      JSON.stringify({
        format: 'bingo-platform-export',
        exportVersion: '2.1',
        sections: ['members'],
        members: [
          makeMember(MOD_UID, 'other_evt', { role: 'event_mod', teamId: 'alpha', displayName: 'ModUser' }),
          makeMember(PLAYER_UID, 'other_evt', { role: 'player', teamId: 'missing_team', isCaptain: true, displayName: 'LostPlayer' }),
          makeMember(NEW_DISCORD_UID, 'other_evt', { role: 'player', teamId: 'alpha', isCaptain: true, displayName: 'Newbie' }),
        ],
      })
    );

    const plan = planCheckpointImport({
      eventId: 'target_evt',
      eventStatus: 'active',
      currentDocument: buildEmptyDoc('target_evt'),
      existingTarget: {
        teams: [makeTeam('alpha', { name: 'Alpha', createdAt: 500 })],
        members: [
          makeMember(ADMIN_UID, 'target_evt', { role: 'event_admin', displayName: 'EventBoss' }),
        ],
        submissions: [],
        adjustments: [],
        teamAccessDocs: [],
        existingUserUids: new Set([MOD_UID]),
      },
      checkpoint,
      options: {
        sections: ['members'],
        mode: 'replace',
        includeStaffRoles: false,
        actor: EVENT_ADMIN_ACTOR,
      },
    });

    // Importing admin is NOT deleted in Replace mode
    expect(plan.memberUidsToDelete).toEqual([]);
    expect(plan.warnings.some((w) => w.code === 'self_lockout_protected')).toBe(true);
    // Mod downgraded to player because includeStaffRoles=false
    const modMember = plan.membersToUpsert.find((m) => m.uid === MOD_UID);
    expect(modMember?.role).toBe('player');
    // Missing team cleared with warning
    const lostPlayer = plan.membersToUpsert.find((m) => m.uid === PLAYER_UID);
    expect(lostPlayer?.teamId).toBeNull();
    expect(lostPlayer?.isCaptain).toBe(false);
    expect(plan.warnings.some((w) => w.code === 'cleared_team_assignment')).toBe(true);
    // Alpha roster rebuilt from final members
    const rebuiltAlpha = plan.teamsToUpsert.find((t) => t.id === 'alpha');
    expect(rebuiltAlpha?.createdAt).toBe(500);
    expect(rebuiltAlpha?.captainId).toBe(NEW_DISCORD_UID);
    expect(rebuiltAlpha?.roster.map((r) => r.uid).sort()).toEqual([MOD_UID, NEW_DISCORD_UID].sort());
    // Global user stubs created ONLY for missing UIDs (not MOD_UID)
    expect(plan.usersToCreate.map((u) => u.uid).sort()).toEqual(
      [NEW_DISCORD_UID, PLAYER_UID].sort()
    );
  });

  it('creates legacy_* global stubs only for Site Admins and warns for Event Admins', () => {
    const checkpoint = parseEventCheckpoint(
      JSON.stringify({
        format: 'bingo-platform-export',
        exportVersion: '2.1',
        sections: ['members'],
        members: [makeMember(LEGACY_UID, 'evt', { displayName: 'OldTimer' })],
        legacyUsers: [{ uid: LEGACY_UID, discordId: LEGACY_UID, displayName: 'OldTimer', isLegacyAccount: true }],
      })
    );

    const baseTarget = {
      teams: [],
      members: [],
      submissions: [],
      adjustments: [],
      teamAccessDocs: [],
      existingUserUids: new Set<string>(),
    };

    const eventAdminPlan = planCheckpointImport({
      eventId: 'evt',
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc('evt'),
      existingTarget: baseTarget,
      checkpoint,
      options: {
        sections: ['members'],
        mode: 'merge',
        includeStaffRoles: false,
        actor: EVENT_ADMIN_ACTOR,
      },
    });
    expect(eventAdminPlan.usersToCreate).toHaveLength(0);
    expect(eventAdminPlan.warnings.some((w) => w.code === 'legacy_user_stub_skipped')).toBe(true);

    const siteAdminPlan = planCheckpointImport({
      eventId: 'evt',
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc('evt'),
      existingTarget: baseTarget,
      checkpoint,
      options: {
        sections: ['members'],
        mode: 'merge',
        includeStaffRoles: false,
        actor: SITE_ADMIN_ACTOR,
      },
    });
    expect(siteAdminPlan.usersToCreate.map((u) => u.uid)).toEqual([LEGACY_UID]);
  });

  it('handles adjustment immutable conflicts and draft delete vs active revoke in Replace mode', async () => {
    const persistence = createInMemoryCheckpointPersistence({ evt: 'active' });
    persistence.store.teams.evt = { alpha: makeTeam('alpha') };
    persistence.store.adjustments.evt = {
      adj_conflict: makeAdjustment('adj_conflict', 'evt', 'alpha', { delta: 10, reason: 'Original' }),
      adj_extra: makeAdjustment('adj_extra', 'evt', 'alpha', { delta: 4, reason: 'Extra post-cp' }),
    };

    const checkpoint = parseEventCheckpoint(
      JSON.stringify({
        format: 'bingo-platform-export',
        exportVersion: '2.1',
        sections: ['progress'],
        submissions: [makeSubmission('sub_orphan', 'evt', 'missing_team', 'missing_tile')],
        adjustments: [
          makeAdjustment('adj_conflict', 'evt', 'alpha', { delta: 99, reason: 'Modified' }),
          makeAdjustment('adj_new_rev', 'evt', 'alpha', {
            delta: 2,
            isRevoked: true,
            revokedAt: 9000,
            revokedByUid: ADMIN_UID,
            revokedByName: 'EventBoss',
            revokeReason: 'Already undone',
          }),
        ],
      })
    );

    const res = await executeCheckpointImport({
      eventId: 'evt',
      eventStatus: 'active',
      currentDocument: buildEmptyDoc('evt'),
      checkpoint,
      sections: ['progress'],
      mode: 'replace',
      includeStaffRoles: false,
      actor: EVENT_ADMIN_ACTOR,
      isOnline: true,
      persistence,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Extra adjustment REVOKED (not deleted) on active event
    expect(persistence.store.adjustments.evt.adj_extra.isRevoked).toBe(true);
    expect(persistence.store.adjustments.evt.adj_extra.revokeReason).toBe(
      'Revoked by Checkpoint Restore'
    );
    // Conflicting core fields skipped with warning
    expect(persistence.store.adjustments.evt.adj_conflict.delta).toBe(10);
    expect(res.warnings.some((w) => w.code === 'adjustment_immutable_conflict')).toBe(true);
    // New revoked adjustment created un-revoked then revoked in Phase 2
    expect(persistence.store.adjustments.evt.adj_new_rev.isRevoked).toBe(true);
    expect(persistence.store.adjustments.evt.adj_new_rev.revokeReason).toBe('Already undone');
    // Missing team/tile warnings surfaced
    expect(res.warnings.some((w) => w.code === 'missing_submission_team')).toBe(true);
    expect(res.warnings.some((w) => w.code === 'missing_submission_tile')).toBe(true);
  });

  it('blocks imports on archived events and allows offline board-only local draft imports', async () => {
    const persistence = createInMemoryCheckpointPersistence({ evt: 'archived' });
    const fullCp = parseEventCheckpoint(
      JSON.stringify({
        format: 'bingo-platform-export',
        exportVersion: '2.1',
        sections: ['config', 'boards', 'teams'],
        config: buildDefaultEventConfig({ id: 'evt', pageTitle: 'Offline Board' }),
        tiles: { t1: makeTile('t1') },
        tileOrder: ['t1'],
        teams: [makeTeam('t1')],
      })
    );

    const archivedRes = await executeCheckpointImport({
      eventId: 'evt',
      eventStatus: 'archived',
      currentDocument: buildEmptyDoc('evt'),
      checkpoint: fullCp,
      sections: ['config', 'boards'],
      mode: 'merge',
      includeStaffRoles: false,
      actor: EVENT_ADMIN_ACTOR,
      isOnline: true,
      persistence,
    });
    expect(archivedRes.ok).toBe(false);
    if (!archivedRes.ok) expect(archivedRes.code).toBe('read_only');

    const offlineTeamsRes = await executeCheckpointImport({
      eventId: 'evt',
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc('evt'),
      checkpoint: fullCp,
      sections: ['config', 'teams'],
      mode: 'merge',
      includeStaffRoles: false,
      actor: EVENT_ADMIN_ACTOR,
      isOnline: false,
      persistence,
    });
    expect(offlineTeamsRes.ok).toBe(false);
    if (!offlineTeamsRes.ok) expect(offlineTeamsRes.code).toBe('offline');

    const offlineBoardRes = await executeCheckpointImport({
      eventId: 'evt',
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc('evt'),
      checkpoint: fullCp,
      sections: ['config', 'boards'],
      mode: 'merge',
      includeStaffRoles: false,
      actor: EVENT_ADMIN_ACTOR,
      isOnline: false,
      persistence,
    });
    expect(offlineBoardRes.ok).toBe(true);
    if (offlineBoardRes.ok) {
      expect(offlineBoardRes.boardSaved).toBe(false);
      expect(offlineBoardRes.document?.tileOrder).toEqual(['t1']);
    }
  });

  it('backfills single-board boardImageUrl on export, import, and getBoardCanvasMeta when boardMetaById.board_1 is null', () => {
    const docWithNullMeta: BoardDocument = {
      config: buildDefaultEventConfig({
        id: 'single_evt',
        boardImageUrl: 'https://i.postimg.cc/real/board.png',
        boardImageLowResUrl: 'https://i.postimg.cc/real/board_low.png',
        virtualWidth: 3000,
        virtualHeight: 2000,
      }),
      tiles: { t1: makeTile('t1') },
      tileOrder: ['t1'],
      boardMetaById: {
        board_1: {
          boardImageUrl: null,
          boardImageLowResUrl: null,
          canvasBackgroundColor: null,
          virtualWidth: 3000,
          virtualHeight: 2000,
        },
      },
    };

    // Direct canvas meta lookup falls back to config URL
    expect(getBoardCanvasMeta(docWithNullMeta, 'board_1').boardImageUrl).toBe(
      'https://i.postimg.cc/real/board.png'
    );
    expect(getBoardCanvasMeta(docWithNullMeta, 'board_1').boardImageLowResUrl).toBe(
      'https://i.postimg.cc/real/board_low.png'
    );

    // Export backfills boardMetaById.board_1 from config
    const exported = buildEventCheckpoint({
      eventId: 'single_evt',
      document: docWithNullMeta,
      sections: ['config', 'boards'],
      snapshot: {
        boardMetaById: {
          board_1: {
            boardImageUrl: null,
            boardImageLowResUrl: null,
            canvasBackgroundColor: null,
            virtualWidth: 3000,
            virtualHeight: 2000,
          },
        },
      },
    });
    expect(exported.boardMetaById?.board_1.boardImageUrl).toBe(
      'https://i.postimg.cc/real/board.png'
    );
    expect(exported.boardMetaById?.board_1.boardImageLowResUrl).toBe(
      'https://i.postimg.cc/real/board_low.png'
    );

    // Importing an already-exported JSON with null boardMetaById.board_1 also backfills
    const olderExport = parseEventCheckpoint(
      JSON.stringify({
        format: 'bingo-platform-export',
        exportVersion: '2.1',
        sections: ['config', 'boards'],
        config: {
          id: 'old_single',
          pageTitle: 'Legacy Single Board',
          boardImageUrl: 'https://i.postimg.cc/old/hex-tile-race.png',
          boardImageLowResUrl: null,
          virtualWidth: 3000,
          virtualHeight: 2000,
        },
        tiles: { t1: makeTile('t1') },
        tileOrder: ['t1'],
        boardMetaById: {
          board_1: {
            boardImageUrl: null,
            boardImageLowResUrl: null,
            canvasBackgroundColor: null,
            virtualWidth: 3000,
            virtualHeight: 2000,
          },
        },
      })
    );
    const plan = planCheckpointImport({
      eventId: 'restored_single',
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc('restored_single'),
      existingTarget: {
        teams: [],
        members: [],
        submissions: [],
        adjustments: [],
        teamAccessDocs: [],
        existingUserUids: new Set(),
      },
      checkpoint: olderExport,
      options: {
        sections: ['config', 'boards'],
        mode: 'merge',
        includeStaffRoles: false,
        actor: EVENT_ADMIN_ACTOR,
      },
    });
    expect(plan.nextBoardDocument?.boardMetaById?.board_1.boardImageUrl).toBe(
      'https://i.postimg.cc/old/hex-tile-race.png'
    );
  });

  it('resolveCheckpointReadRequirements maps section subsets accurately and in-memory readTargetState honors them', async () => {
    expect(resolveCheckpointReadRequirements(['config', 'boards'])).toEqual({
      needTeams: false,
      needMembers: false,
      needProgress: false,
      needCandidateUids: false,
    });
    expect(resolveCheckpointReadRequirements(['teams'])).toEqual({
      needTeams: true,
      needMembers: true,
      needProgress: false,
      needCandidateUids: true,
    });
    expect(resolveCheckpointReadRequirements(['members'])).toEqual({
      needTeams: true,
      needMembers: true,
      needProgress: false,
      needCandidateUids: true,
    });
    expect(resolveCheckpointReadRequirements(['progress'])).toEqual({
      needTeams: true,
      needMembers: false,
      needProgress: true,
      needCandidateUids: true,
    });
    expect(resolveCheckpointReadRequirements(['teams', 'progress'])).toEqual({
      needTeams: true,
      needMembers: true,
      needProgress: true,
      needCandidateUids: true,
    });

    const persistence = createInMemoryCheckpointPersistence({ evt: 'draft' });
    persistence.store.teams.evt = { alpha: makeTeam('alpha') };
    persistence.store.members.evt = { [PLAYER_UID]: makeMember(PLAYER_UID, 'evt') };
    persistence.store.submissions.evt = {
      sub_1: makeSubmission('sub_1', 'evt', 'alpha', 't1'),
    };
    persistence.store.users[PLAYER_UID] = {
      uid: PLAYER_UID,
      discordId: '33333333333333333',
      isLegacyAccount: false,
      hasLoggedIn: true,
      isSiteAdmin: false,
      discordUsername: 'p1',
      discordDisplayName: 'P1',
      discordGuildProfiles: {},
      username: 'p1',
      displayName: 'P1',
      avatarUrl: null,
      privilegedViewMode: 'competitor',
      createdForEventId: 'evt',
      createdAt: 1,
      updatedAt: 1,
    };

    const boardOnlyState = await persistence.readTargetState('evt', {
      sections: ['config', 'boards'],
      candidateUserUids: [PLAYER_UID],
    });
    expect(boardOnlyState.teams).toEqual([]);
    expect(boardOnlyState.members).toEqual([]);
    expect(boardOnlyState.submissions).toEqual([]);
    expect(boardOnlyState.existingUserUids.size).toBe(0);

    const progressOnlyState = await persistence.readTargetState('evt', {
      sections: ['progress'],
      candidateUserUids: [PLAYER_UID],
    });
    expect(progressOnlyState.teams).toHaveLength(1);
    expect(progressOnlyState.members).toEqual([]);
    expect(progressOnlyState.submissions).toHaveLength(1);
    expect(progressOnlyState.existingUserUids.has(PLAYER_UID)).toBe(true);
  });

  it('formatCheckpointExportSummary and buildCheckpointImportSummary produce consistent online & offline summaries', () => {
    const exported = buildEventCheckpoint({
      eventId: 'evt_sum',
      document: {
        config: buildDefaultEventConfig({ id: 'evt_sum', pageTitle: 'Summary Event' }),
        tiles: { t1: makeTile('t1') },
        tileOrder: ['t1'],
      },
      sections: ['config', 'boards', 'teams', 'members', 'progress'],
      snapshot: {
        teams: [makeTeam('alpha')],
        members: [makeMember(PLAYER_UID, 'evt_sum')],
        submissions: [makeSubmission('sub_1', 'evt_sum', 'alpha', 't1')],
        adjustments: [makeAdjustment('adj_1', 'evt_sum', 'alpha')],
      },
    });
    expect(formatCheckpointExportSummary(exported)).toBe(
      'config, 1 tiles, 1 teams, 1 members, 1 submissions, 1 adjustments'
    );

    const parsed = parseEventCheckpoint(serializeEventCheckpoint(exported));
    const plan = planCheckpointImport({
      eventId: 'evt_dst',
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc('evt_dst'),
      existingTarget: {
        teams: [],
        members: [],
        submissions: [],
        adjustments: [],
        teamAccessDocs: [],
        existingUserUids: new Set(),
      },
      checkpoint: parsed,
      options: {
        sections: parsed.availableSections,
        mode: 'merge',
        includeStaffRoles: false,
        actor: EVENT_ADMIN_ACTOR,
      },
    });

    const onlineSummary = buildCheckpointImportSummary({
      plan,
      eventId: 'evt_dst',
      sourceLabel: 'backup.json',
      mode: 'merge',
      boardSaved: true,
      recalculated: true,
      warningCount: plan.warnings.length,
      completedAt: 12345,
    });
    expect(onlineSummary.boardSaved).toBe(true);
    expect(onlineSummary.recalculated).toBe(true);
    expect(onlineSummary.items).toContain('config "Summary Event"');
    expect(onlineSummary.items).toContain('1 tiles');
    expect(onlineSummary.items).toContain('scores recalculated');

    const offlineSummary = buildCheckpointImportSummary({
      plan,
      eventId: 'evt_dst',
      sourceLabel: 'backup.json',
      mode: 'merge',
      boardSaved: false,
      recalculated: false,
      warningCount: 0,
      completedAt: 12345,
    });
    expect(offlineSummary.boardSaved).toBe(false);
    expect(offlineSummary.items).toEqual(['Config "Summary Event"', '1 tile(s)']);
  });

  it('surfaces board_prerequisite warnings for cycles inside imported mixed unlockConditions', () => {
    const cyclic = parseEventCheckpoint(
      JSON.stringify({
        format: 'bingo-platform-export',
        exportVersion: '2.1',
        sections: ['boards'],
        tiles: {
          A: makeTile('A', {
            unlockConditions: [
              {
                allOf: [
                  { type: 'tile', tileId: 'B' },
                  { type: 'board_points', boardIds: ['board_1'], minPoints: 5 },
                ],
              },
            ],
          }),
          B: makeTile('B', {
            unlockConditions: [{ allOf: [{ type: 'tile', tileId: 'A' }] }],
          }),
        },
        tileOrder: ['A', 'B'],
      })
    );

    const plan = planCheckpointImport({
      eventId: 'evt_cycle',
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc('evt_cycle'),
      existingTarget: {
        teams: [],
        members: [],
        submissions: [],
        adjustments: [],
        teamAccessDocs: [],
        existingUserUids: new Set(),
      },
      checkpoint: cyclic,
      options: {
        sections: ['boards'],
        mode: 'merge',
        includeStaffRoles: false,
        actor: EVENT_ADMIN_ACTOR,
      },
    });
    expect(plan.boardWarnings.some((w) => w.code === 'prerequisite_cycle')).toBe(true);
    expect(plan.warnings.some((w) => w.code === 'board_prerequisite')).toBe(true);
  });

  it('rebuilds team rosters numerically and preserves hasLoggedIn from users and prior roster', () => {
    const p2Uid = 'discord_200000000000000002';
    const p10Uid = 'discord_200000000000000010';
    const preJoinUid = 'discord_200000000000000099';
    const unknownUid = 'discord_200000000000000111';

    const checkpoint = parseEventCheckpoint(
      JSON.stringify({
        format: 'bingo-platform-export',
        exportVersion: '2.1',
        sections: ['teams', 'members'],
        teams: [
          makeTeam('alpha', {
            name: 'Alpha',
            roster: [
              {
                uid: p10Uid,
                discordId: '200000000000000010',
                displayName: 'Player 10',
                avatarUrl: null,
                isCaptain: false,
                isLegacyAccount: false,
                hasLoggedIn: true,
              },
            ],
          }),
        ],
        members: [
          makeMember(p10Uid, 'evt_roster', { teamId: 'alpha', displayName: 'Player 10' }),
          makeMember(p2Uid, 'evt_roster', { teamId: 'alpha', displayName: 'Player 2' }),
          makeMember(preJoinUid, 'evt_roster', { teamId: 'alpha', displayName: 'PreJoinUser' }),
          makeMember(unknownUid, 'evt_roster', { teamId: 'alpha', displayName: 'UnknownStub' }),
          makeMember(LEGACY_UID, 'evt_roster', { teamId: 'alpha', displayName: 'LegacyOne' }),
        ],
      })
    );

    const plan = planCheckpointImport({
      eventId: 'evt_roster',
      eventStatus: 'draft',
      currentDocument: buildEmptyDoc('evt_roster'),
      existingTarget: {
        teams: [],
        members: [],
        submissions: [],
        adjustments: [],
        teamAccessDocs: [],
        existingUserUids: new Set([p2Uid, preJoinUid, LEGACY_UID]),
        existingUsersByUid: new Map([
          [p2Uid, { uid: p2Uid, hasLoggedIn: true, isLegacyAccount: false }],
          [preJoinUid, { uid: preJoinUid, hasLoggedIn: false, isLegacyAccount: false }],
          [LEGACY_UID, { uid: LEGACY_UID, hasLoggedIn: true, isLegacyAccount: true }],
        ]),
      },
      checkpoint,
      options: {
        sections: ['teams', 'members'],
        mode: 'merge',
        includeStaffRoles: false,
        actor: EVENT_ADMIN_ACTOR,
      },
    });

    const alpha = plan.teamsToUpsert.find((t) => t.id === 'alpha');
    expect(alpha?.roster.map((r) => r.displayName)).toEqual([
      'LegacyOne',
      'Player 2',
      'Player 10',
      'PreJoinUser',
      'UnknownStub',
    ]);
    const byUid = new Map((alpha?.roster ?? []).map((r) => [r.uid, r]));
    expect(byUid.get(LEGACY_UID)?.hasLoggedIn).toBe(false);
    expect(byUid.get(p2Uid)?.hasLoggedIn).toBe(true);
    expect(byUid.get(p10Uid)?.hasLoggedIn).toBe(true); // preserved from incoming team roster
    expect(byUid.get(preJoinUid)?.hasLoggedIn).toBe(false); // pre-join NOT marked logged in
    expect(byUid.get(unknownUid)?.hasLoggedIn).toBe(false); // conservative default
  });
});
