import { describe, it, expect } from 'vitest';
import {
  cleanEvidenceItems,
  computeSubmissionDiffs,
  createInitialLiveSubmissionGuardState,
  createInMemorySubmissionStore,
  createSubmissionService,
  filterAndSortReviewQueue,
  formatModerationFeedback,
  formatTimestampForDateTimeInput,
  getSubmissionLastActorName,
  getSubmissionLastEditedAt,
  getSubmissionRevision,
  isSelfTeamReview,
  MODERATION_FEEDBACK_PRESETS,
  parseDateTimeInputToTimestamp,
  prepareModerationAction,
  prepareTeamSubmission,
  reduceLiveSubmissionGuard,
  resolveContributors,
  resolveModerationCompletedAtOverride,
  shouldPromptMissingContributors,
  SubmissionConflictError,
  SubmissionValidationError,
  validateSubmissionEvidence,
} from '../src/domain/submission';
import type {
  Submission,
  TeamDefinition,
  TeamRosterMember,
  TileDefinition,
} from '../src/types';

const playerActor = {
  uid: 'discord_1',
  discordId: '1',
  displayName: 'Alice',
  avatarUrl: null,
};

const modReviewer = {
  uid: 'discord_99',
  discordId: '99',
  displayName: 'HeadMod',
};

const sampleEvidence = [{ id: 'ev_1', label: 'Drop', url: 'https://imgur.com/drop.png' }];

const baseTeamParams = {
  eventId: 'ev_test',
  tileId: 'T1',
  tileName: 'Bandos Chestplate',
  teamId: 'team_a',
  teamName: 'Team A',
  actor: playerActor,
  contributingPlayerIds: ['discord_1'],
  contributingPlayers: ['Alice'],
  evidence: sampleEvidence,
  notes: null,
};

describe('Submission & Moderation Workflow Domain Module', () => {
  describe('Evidence cleaning & validation', () => {
    it('trims fields and removes empty items', () => {
      const cleaned = cleanEvidenceItems([
        { id: '1', label: '  Drop  ', url: '  https://imgur.com/a.png  ' },
        { id: '2', label: '   ', url: '' },
      ]);
      expect(cleaned).toEqual([{ id: '1', label: 'Drop', url: 'https://imgur.com/a.png' }]);
    });

    it('allows empty evidence on drafts but requires valid http/https URLs on submit', () => {
      expect(validateSubmissionEvidence([], 'partially_complete').ok).toBe(true);

      const missing = validateSubmissionEvidence(
        [{ id: '1', label: 'Note only', url: '' }],
        'submitted'
      );
      expect(missing.ok).toBe(false);

      const badProto = validateSubmissionEvidence(
        [{ id: '1', label: 'Bad', url: 'javascript:alert(1)' }],
        'submitted'
      );
      expect(badProto.ok).toBe(false);

      const invalidUrl = validateSubmissionEvidence(
        [{ id: '1', label: 'Bad', url: 'not-a-url' }],
        'submitted'
      );
      expect(invalidUrl.ok).toBe(false);

      const dotlessHost = validateSubmissionEvidence(
        [{ id: '1', label: 'Typo', url: 'https://sgfsdg' }],
        'submitted'
      );
      expect(dotlessHost.ok).toBe(false);

      const dotlessDraft = validateSubmissionEvidence(
        [{ id: '1', label: 'Draft Typo', url: 'https://sgfsdg' }],
        'partially_complete'
      );
      expect(dotlessDraft.ok).toBe(true);

      const valid = validateSubmissionEvidence(sampleEvidence, 'submitted');
      expect(valid.ok).toBe(true);
      if (valid.ok) {
        expect(valid.primaryUrl).toBe('https://imgur.com/drop.png');
      }
    });
  });

  describe('Completion Time (completedAt) & feedback state machine', () => {
    it('sets completedAt on create submit and leaves null on create draft', () => {
      const draft = prepareTeamSubmission({
        ...baseTeamParams,
        evidence: [],
        targetStatus: 'partially_complete',
        existing: null,
        now: 1000,
      });
      expect(draft.status).toBe('partially_complete');
      expect(draft.completedAt).toBeNull();
      expect(draft.adminFeedback).toBeNull();

      const submitted = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: null,
        now: 2000,
      });
      expect(submitted.status).toBe('submitted');
      expect(submitted.completedAt).toBe(2000);
      expect(submitted.adminFeedback).toBeNull();
    });

    it('stamps completedAt when submitting a draft and resets on voluntary revert to draft', () => {
      const draft = prepareTeamSubmission({
        ...baseTeamParams,
        evidence: [],
        targetStatus: 'partially_complete',
        existing: null,
        now: 1000,
      });

      const submitted = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: draft,
        now: 2500,
      });
      expect(submitted.completedAt).toBe(2500);
      expect(submitted.submittedAt).toBe(1000);

      const reverted = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'partially_complete',
        existing: submitted,
        now: 3000,
      });
      expect(reverted.status).toBe('partially_complete');
      expect(reverted.completedAt).toBeNull();
      expect(reverted.history[reverted.history.length - 1].changes).toContainEqual({
        field: 'CompletedAt',
        from: new Date(2500).toISOString(),
        to: '(reset)',
      });
    });

    it('preserves completedAt through minor-fix needs_action -> draft -> resubmit and clears feedback on resubmit', () => {
      const initial = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: null,
        now: 1000,
      });

      const needsActionKeep = prepareModerationAction({
        existing: initial,
        reviewer: modReviewer,
        newStatus: 'needs_action',
        feedback: 'Evidence image / link is broken or unreadable',
        completionTimePolicy: 'keep',
        now: 2000,
      });
      expect(needsActionKeep.status).toBe('needs_action');
      expect(needsActionKeep.completedAt).toBe(1000);
      expect(needsActionKeep.adminFeedback).toBe('Evidence image / link is broken or unreadable');

      // Player saves a draft while fixing the broken link — must keep completedAt AND adminFeedback
      const draftWhileFixing = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'partially_complete',
        notes: 'Finding backup screenshot',
        existing: needsActionKeep,
        now: 2500,
      });
      expect(draftWhileFixing.status).toBe('partially_complete');
      expect(draftWhileFixing.completedAt).toBe(1000);
      expect(draftWhileFixing.adminFeedback).toBe('Evidence image / link is broken or unreadable');

      // Player resubmits — keeps original completedAt (1000) and clears adminFeedback
      const resubmitted = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: draftWhileFixing,
        now: 3000,
      });
      expect(resubmitted.status).toBe('submitted');
      expect(resubmitted.completedAt).toBe(1000);
      expect(resubmitted.adminFeedback).toBeNull();
    });

    it('resets completedAt on incomplete needs_action and records new completedAt on resubmit', () => {
      const initial = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: null,
        now: 1000,
      });

      const needsActionReset = prepareModerationAction({
        existing: initial,
        reviewer: modReviewer,
        newStatus: 'needs_action',
        feedback: 'Tile task not yet completed',
        completionTimePolicy: 'reset',
        now: 2000,
      });
      expect(needsActionReset.completedAt).toBeNull();
      expect(needsActionReset.history[needsActionReset.history.length - 1].changes).toContainEqual({
        field: 'CompletedAt',
        from: new Date(1000).toISOString(),
        to: '(reset)',
      });

      // Saving draft keeps it null
      const draft = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'partially_complete',
        existing: needsActionReset,
        now: 2500,
      });
      expect(draft.completedAt).toBeNull();

      // Resubmitting stamps the new completion time (4000)
      const resubmitted = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: draft,
        now: 4000,
      });
      expect(resubmitted.completedAt).toBe(4000);
      expect(resubmitted.adminFeedback).toBeNull();
    });

    it('stamps now (not draft creation submittedAt) when a mod verifies a draft directly', () => {
      const draft = prepareTeamSubmission({
        ...baseTeamParams,
        evidence: [],
        targetStatus: 'partially_complete',
        existing: null,
        now: 1000,
      });
      expect(draft.completedAt).toBeNull();

      const verified = prepareModerationAction({
        existing: draft,
        reviewer: modReviewer,
        newStatus: 'verified',
        feedback: null,
        now: 9000,
      });
      expect(verified.status).toBe('verified');
      expect(verified.completedAt).toBe(9000);
      expect(verified.submittedAt).toBe(1000);
    });

    it('resets completedAt when a mod reverts a submission to draft', () => {
      const submitted = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: null,
        now: 1000,
      });

      const reverted = prepareModerationAction({
        existing: submitted,
        reviewer: modReviewer,
        newStatus: 'partially_complete',
        now: 5000,
      });
      expect(reverted.status).toBe('partially_complete');
      expect(reverted.completedAt).toBeNull();
    });

    it('preserves completedAt on same-status player edit and archive', () => {
      const submitted = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: null,
        now: 1000,
      });

      const editedPlayers = prepareModerationAction({
        existing: submitted,
        reviewer: modReviewer,
        contributingPlayerIds: ['discord_1', 'discord_2'],
        contributingPlayers: ['Alice', 'Bob'],
        now: 2000,
      });
      expect(editedPlayers.completedAt).toBe(1000);
      expect(editedPlayers.history[editedPlayers.history.length - 1].action).toBe('Admin Edit');

      const archived = prepareModerationAction({
        existing: editedPlayers,
        reviewer: modReviewer,
        archive: true,
        now: 3000,
      });
      expect(archived.isArchived).toBe(true);
      expect(archived.completedAt).toBe(1000);
      expect(archived.history[archived.history.length - 1].action).toBe('Archive Submission');
    });

    it('falls back to submittedAt only when keeping time on submitted/verified with null completedAt', () => {
      const legacySubmitted: Submission = {
        ...prepareTeamSubmission({
          ...baseTeamParams,
          targetStatus: 'submitted',
          existing: null,
          now: 1234,
        }),
        completedAt: null,
      };

      const keptFromSubmitted = prepareModerationAction({
        existing: legacySubmitted,
        reviewer: modReviewer,
        newStatus: 'needs_action',
        completionTimePolicy: 'keep',
        feedback: 'Missing timestamp',
        now: 5000,
      });
      expect(keptFromSubmitted.completedAt).toBe(1234);

      const draft = prepareTeamSubmission({
        ...baseTeamParams,
        evidence: [],
        targetStatus: 'partially_complete',
        existing: null,
        now: 1234,
      });
      const keptFromDraft = prepareModerationAction({
        existing: draft,
        reviewer: modReviewer,
        newStatus: 'needs_action',
        completionTimePolicy: 'keep',
        feedback: 'Needs screenshot',
        now: 5000,
      });
      expect(keptFromDraft.completedAt).toBeNull();
    });

    it('rejects team edits on verified or archived submissions', () => {
      const submitted = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: null,
        now: 1000,
      });
      const verified = prepareModerationAction({
        existing: submitted,
        reviewer: modReviewer,
        newStatus: 'verified',
        now: 2000,
      });
      expect(() =>
        prepareTeamSubmission({
          ...baseTeamParams,
          targetStatus: 'submitted',
          existing: verified,
          now: 3000,
        })
      ).toThrow(SubmissionValidationError);

      const archived = prepareModerationAction({
        existing: submitted,
        reviewer: modReviewer,
        archive: true,
        now: 2000,
      });
      expect(() =>
        prepareTeamSubmission({
          ...baseTeamParams,
          targetStatus: 'submitted',
          existing: archived,
          now: 3000,
        })
      ).toThrow(SubmissionValidationError);
    });
  });

  describe('Diffs, presets, revisions, contributors, permissions & queue sorting', () => {
    it('defines categorized feedback presets with default completionTimePolicy', () => {
      expect(MODERATION_FEEDBACK_PRESETS.some((p) => p.category === 'minor_fix')).toBe(true);
      expect(MODERATION_FEEDBACK_PRESETS.some((p) => p.category === 'incomplete')).toBe(true);
      for (const preset of MODERATION_FEEDBACK_PRESETS) {
        expect(preset.defaultCompletionTimePolicy).toBe(
          preset.category === 'minor_fix' ? 'keep' : 'reset'
        );
      }
    });

    it('records CompletedAt diffs on set and reset', () => {
      expect(
        computeSubmissionDiffs({ completedAt: null }, { completedAt: 5000 })
      ).toEqual([
        {
          field: 'CompletedAt',
          from: '(unset)',
          to: new Date(5000).toISOString(),
        },
      ]);

      expect(
        computeSubmissionDiffs({ completedAt: 5000 }, { completedAt: null })
      ).toEqual([
        {
          field: 'CompletedAt',
          from: new Date(5000).toISOString(),
          to: '(reset)',
        },
      ]);
    });

    it('resolves contributors cleanly across deduplication, RSN renames, departures, and legacy names', () => {
      const roster: TeamRosterMember[] = [
        {
          uid: 'discord_1',
          discordId: '1',
          displayName: 'AliceRenamed',
          avatarUrl: null,
          isCaptain: false,
          isLegacyAccount: false,
          hasLoggedIn: true,
        },
      ];
      const existing: Submission = {
        ...prepareTeamSubmission({
          ...baseTeamParams,
          targetStatus: 'submitted',
          existing: null,
          now: 1000,
        }),
        contributingPlayerIds: ['discord_1', 'discord_left'],
        contributingPlayers: ['AliceOld', 'DepartedMate'],
      };

      expect(
        resolveContributors(['discord_1', 'discord_1', 'discord_left'], roster, { existing })
      ).toEqual({
        ids: ['discord_1', 'discord_left'],
        names: ['AliceRenamed', 'DepartedMate'],
      });

      const legacyNameOnly: Submission = {
        ...existing,
        contributingPlayerIds: [],
        contributingPlayers: ['LegacyPlayer'],
      };
      expect(resolveContributors([], roster, { existing: legacyNameOnly })).toEqual({
        ids: [],
        names: ['LegacyPlayer'],
      });
    });

    it('computes revision tokens, last edited timestamps, and actor names', () => {
      expect(getSubmissionRevision(null)).toBe('none');
      const sub = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: null,
        now: 1000,
      });
      const edited = prepareModerationAction({
        existing: sub,
        reviewer: modReviewer,
        contributingPlayerIds: ['discord_1'],
        contributingPlayers: ['Alice'],
        now: 2500,
      });

      expect(getSubmissionLastEditedAt(edited)).toBe(2500);
      expect(getSubmissionLastActorName(edited)).toBe('HeadMod');
      expect(getSubmissionRevision(edited)).toBe(`${sub.id}:2:2500`);
    });

    it('detects self-team review warnings', () => {
      expect(isSelfTeamReview({ teamId: 'team_a' }, { teamId: 'team_a' })).toBe(true);
      expect(isSelfTeamReview({ teamId: 'team_a' }, { teamId: 'team_b' })).toBe(false);
      expect(isSelfTeamReview({ teamId: null }, { teamId: 'team_a' })).toBe(false);
    });

    it('filters and sorts review queue naturally', () => {
      const sub1 = prepareTeamSubmission({
        ...baseTeamParams,
        tileId: 'T2',
        tileName: 'Zulrah',
        teamId: 'team_a',
        teamName: 'Alpha',
        targetStatus: 'submitted',
        existing: null,
        now: 1000,
      });
      const sub2 = prepareTeamSubmission({
        ...baseTeamParams,
        tileId: 'T10',
        tileName: 'Bandos',
        teamId: 'team_b',
        teamName: 'Beta',
        targetStatus: 'needs_action',
        existing: null,
        now: 2000,
      });

      const tiles = {} as Record<string, TileDefinition>;
      const teams = {
        team_a: { id: 'team_a', name: 'Alpha' } as TeamDefinition,
        team_b: { id: 'team_b', name: 'Beta' } as TeamDefinition,
      };

      const sorted = filterAndSortReviewQueue({
        submissions: [sub2, sub1],
        statusFilters: {
          submitted: true,
          needs_action: true,
          partially_complete: false,
          verified: false,
        },
        teamFilter: 'all',
        searchTerm: '',
        tiles,
        teams,
        sortCol: 'tileId',
        sortDir: 'ascending',
      });
      expect(sorted.map((s) => s.tileId)).toEqual(['T2', 'T10']);

      const searched = filterAndSortReviewQueue({
        submissions: [sub2, sub1],
        statusFilters: {
          submitted: true,
          needs_action: true,
          partially_complete: false,
          verified: false,
        },
        teamFilter: 'all',
        searchTerm: 'bandos',
        tiles,
        teams,
        sortCol: 'lastEdited',
        sortDir: 'descending',
      });
      expect(searched.map((s) => s.tileId)).toEqual(['T10']);
    });
  });

  describe('SubmissionStore Persistence Seam & Concurrency', () => {
    const bobActor = {
      uid: 'discord_2',
      discordId: '2',
      displayName: 'Bob',
      avatarUrl: null,
    };

    const scoringTiles: Record<string, TileDefinition> = {
      T1: { id: 'T1', name: 'Bandos Chestplate', points: 10 } as TileDefinition,
      T2: { id: 'T2', name: 'Zulrah', points: 5 } as TileDefinition,
    };

    it('creates a submission and rebuilds TeamProgress respecting scoreOnVerifiedOnly', async () => {
      let clock = 1000;
      const store = createInMemorySubmissionStore({
        teamIdsByEvent: { ev_test: ['team_a'] },
        scoringContextByEvent: {
          ev_test: { tiles: scoringTiles, scoreOnVerifiedOnly: true },
        },
      });
      const service = createSubmissionService(store, { now: () => clock });

      const saved = await service.saveTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        expectedRevision: 'none',
      });
      expect(saved.status).toBe('submitted');
      expect(store.readCounts.findActiveTeamTileSubmission).toBe(1);
      expect(store.readCounts.listActiveTeamSubmissions).toBe(1);
      expect(store.readCounts.listAllActiveEventSubmissions).toBe(0);
      expect(store.readCounts.progressBatchWrites).toBe(1);
      expect(store.readCounts.progressDocsWritten).toBe(1);

      const progressStrict = store.getProgress('ev_test', 'team_a');
      expect(progressStrict?.totalScore).toBe(0);
      expect(progressStrict?.tileStates.T1.status).toBe('submitted');

      // Now verify as mod -> score becomes 10
      clock = 2000;
      const verified = await service.moderateSubmission({
        submissionId: saved.id,
        eventId: 'ev_test',
        reviewer: modReviewer,
        newStatus: 'verified',
        feedback: null,
        expectedRevision: getSubmissionRevision(saved),
      });
      expect(verified.status).toBe('verified');
      expect(store.getProgress('ev_test', 'team_a')?.totalScore).toBe(10);

      // Flip rule to scoreOnVerifiedOnly = false and recalculate -> submitted counts too
      store.scoringContextByEvent.set('ev_test', {
        tiles: scoringTiles,
        scoreOnVerifiedOnly: false,
      });
      clock = 3000;
      await service.saveTeamSubmission({
        ...baseTeamParams,
        tileId: 'T2',
        tileName: 'Zulrah',
        targetStatus: 'submitted',
        expectedRevision: 'none',
      });
      expect(store.getProgress('ev_test', 'team_a')?.totalScore).toBe(15);
    });

    it('detects pre-tx player-vs-player create conflict and supports reload-and-retry', async () => {
      let clock = 1000;
      const store = createInMemorySubmissionStore({
        teamIdsByEvent: { ev_test: ['team_a'] },
        scoringContextByEvent: {
          ev_test: { tiles: scoringTiles, scoreOnVerifiedOnly: true },
        },
      });
      const service = createSubmissionService(store, { now: () => clock });

      // Alice saves first on empty tile
      const aliceSub = await service.saveTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'partially_complete',
        evidence: [],
        expectedRevision: 'none',
      });

      // Bob still thinks tile has revision 'none' and omits existingSubmissionId
      clock = 2000;
      await expect(
        service.saveTeamSubmission({
          ...baseTeamParams,
          actor: bobActor,
          targetStatus: 'submitted',
          expectedRevision: 'none',
        })
      ).rejects.toMatchObject({
        name: 'SubmissionConflictError',
        actorName: 'Alice',
      });

      try {
        await service.saveTeamSubmission({
          ...baseTeamParams,
          actor: bobActor,
          targetStatus: 'submitted',
          expectedRevision: 'none',
        });
      } catch (err) {
        expect(err).toBeInstanceOf(SubmissionConflictError);
        const conflict = err as SubmissionConflictError;
        expect(conflict.latestSubmission?.id).toBe(aliceSub.id);

        // Reload latest and retry succeeds
        const retried = await service.saveTeamSubmission({
          ...baseTeamParams,
          actor: bobActor,
          targetStatus: 'submitted',
          existingSubmissionId: conflict.latestSubmission?.id ?? null,
          expectedRevision: getSubmissionRevision(conflict.latestSubmission),
        });
        expect(retried.id).toBe(aliceSub.id);
        expect(retried.status).toBe('submitted');
        expect(retried.history).toHaveLength(2);
      }
    });

    it('detects in-tx player-vs-player conflict via before-transaction hook', async () => {
      let clock = 1000;
      const store = createInMemorySubmissionStore({
        teamIdsByEvent: { ev_test: ['team_a'] },
        scoringContextByEvent: {
          ev_test: { tiles: scoringTiles, scoreOnVerifiedOnly: true },
        },
      });
      const service = createSubmissionService(store, { now: () => clock });

      const initial = await service.saveTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'partially_complete',
        evidence: [],
        expectedRevision: 'none',
      });
      const staleRev = getSubmissionRevision(initial);

      // Simulate Alice winning the race right after Bob's pre-tx check and before Bob's tx read
      store.setBeforeTransactionHook(() => {
        store.setBeforeTransactionHook(null);
        const winning = prepareTeamSubmission({
          ...baseTeamParams,
          targetStatus: 'submitted',
          existing: initial,
          now: 2500,
        });
        store.submissions.set(`ev_test::${winning.id}`, winning);
      });

      clock = 3000;
      await expect(
        service.saveTeamSubmission({
          ...baseTeamParams,
          actor: bobActor,
          existingSubmissionId: initial.id,
          targetStatus: 'submitted',
          expectedRevision: staleRev,
        })
      ).rejects.toThrow(SubmissionConflictError);
    });

    it('detects player-vs-mod and mod-vs-player revision conflicts', async () => {
      let clock = 1000;
      const store = createInMemorySubmissionStore({
        teamIdsByEvent: { ev_test: ['team_a'] },
        scoringContextByEvent: {
          ev_test: { tiles: scoringTiles, scoreOnVerifiedOnly: true },
        },
      });
      const service = createSubmissionService(store, { now: () => clock });

      const sub = await service.saveTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        expectedRevision: 'none',
      });
      const rev1 = getSubmissionRevision(sub);

      // Mod marks needs_action first
      clock = 2000;
      const modUpdated = await service.moderateSubmission({
        submissionId: sub.id,
        eventId: 'ev_test',
        reviewer: modReviewer,
        newStatus: 'needs_action',
        feedback: 'Need clearer timestamp',
        completionTimePolicy: 'keep',
        expectedRevision: rev1,
      });
      expect(store.getProgress('ev_test', 'team_a')?.tileStates.T1.status).toBe('needs_action');

      // Player with stale rev1 fails with conflict
      clock = 2500;
      await expect(
        service.saveTeamSubmission({
          ...baseTeamParams,
          existingSubmissionId: sub.id,
          targetStatus: 'submitted',
          expectedRevision: rev1,
        })
      ).rejects.toMatchObject({
        name: 'SubmissionConflictError',
        actorName: 'HeadMod',
      });

      // Player reloads rev2 and saves, then Mod with stale rev2 fails with conflict
      const rev2 = getSubmissionRevision(modUpdated);
      clock = 3000;
      await service.saveTeamSubmission({
        ...baseTeamParams,
        existingSubmissionId: sub.id,
        targetStatus: 'submitted',
        expectedRevision: rev2,
      });

      clock = 3500;
      await expect(
        service.moderateSubmission({
          submissionId: sub.id,
          eventId: 'ev_test',
          reviewer: modReviewer,
          newStatus: 'verified',
          expectedRevision: rev2,
        })
      ).rejects.toMatchObject({
        name: 'SubmissionConflictError',
        actorName: 'Alice',
      });
    });

    it('updates TeamProgress on archive and rejects moderating missing submission', async () => {
      const store = createInMemorySubmissionStore({
        teamIdsByEvent: { ev_test: ['team_a'] },
        scoringContextByEvent: {
          ev_test: { tiles: scoringTiles, scoreOnVerifiedOnly: true },
        },
      });
      const service = createSubmissionService(store, { now: () => 1000 });

      await expect(
        service.moderateSubmission({
          submissionId: 'missing_sub',
          eventId: 'ev_test',
          reviewer: modReviewer,
          newStatus: 'verified',
        })
      ).rejects.toThrow('Submission missing_sub not found');

      const sub = await service.saveTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        expectedRevision: 'none',
      });
      const verified = await service.moderateSubmission({
        submissionId: sub.id,
        eventId: 'ev_test',
        reviewer: modReviewer,
        newStatus: 'verified',
        expectedRevision: getSubmissionRevision(sub),
      });
      expect(store.getProgress('ev_test', 'team_a')?.totalScore).toBe(10);

      await service.moderateSubmission({
        submissionId: sub.id,
        eventId: 'ev_test',
        reviewer: modReviewer,
        archive: true,
        expectedRevision: getSubmissionRevision(verified),
      });
      const afterArchive = store.getProgress('ev_test', 'team_a');
      expect(afterArchive?.totalScore).toBe(0);
      expect(afterArchive?.tileStates.T1).toBeUndefined();
    });

    it('uses 1 shared board context read, 1 event-wide submissions query, and 1 batch write in recalculateAllEventProgress', async () => {
      const subA = prepareModerationAction({
        existing: prepareTeamSubmission({
          ...baseTeamParams,
          teamId: 'team_a',
          tileId: 'T1',
          targetStatus: 'submitted',
          existing: null,
          now: 1000,
        }),
        reviewer: modReviewer,
        newStatus: 'verified',
        now: 1500,
      });
      const subB = prepareModerationAction({
        existing: prepareTeamSubmission({
          ...baseTeamParams,
          teamId: 'team_b',
          teamName: 'Team B',
          tileId: 'T2',
          targetStatus: 'submitted',
          existing: null,
          now: 2000,
        }),
        reviewer: modReviewer,
        newStatus: 'verified',
        now: 2500,
      });
      const archivedA = prepareModerationAction({
        existing: prepareTeamSubmission({
          ...baseTeamParams,
          teamId: 'team_a',
          tileId: 'T2',
          targetStatus: 'submitted',
          existing: null,
          now: 1200,
        }),
        reviewer: modReviewer,
        archive: true,
        now: 1300,
      });

      const store = createInMemorySubmissionStore({
        submissions: [subA, subB, archivedA],
        teamIdsByEvent: { ev_test: ['team_a', 'team_b', 'team_c'] },
        scoringContextByEvent: {
          ev_test: { tiles: scoringTiles, scoreOnVerifiedOnly: true },
        },
      });
      const service = createSubmissionService(store, { now: () => 5000 });

      await service.recalculateAllEventProgress('ev_test');

      expect(store.readCounts.listTeamIds).toBe(1);
      expect(store.readCounts.boardScoringContext).toBe(1);
      expect(store.readCounts.listAllActiveEventSubmissions).toBe(1);
      expect(store.readCounts.listActiveTeamSubmissions).toBe(0);
      expect(store.readCounts.progressBatchWrites).toBe(1);
      expect(store.readCounts.progressDocsWritten).toBe(3);

      expect(store.getProgress('ev_test', 'team_a')?.totalScore).toBe(10);
      expect(store.getProgress('ev_test', 'team_b')?.totalScore).toBe(5);
      expect(store.getProgress('ev_test', 'team_c')?.totalScore).toBe(0);
    });

    it('short-circuits recalculateAllEventProgress with 0 board/submission reads when event has 0 teams', async () => {
      const store = createInMemorySubmissionStore({
        teamIdsByEvent: { ev_empty: [] },
        scoringContextByEvent: {
          ev_empty: { tiles: scoringTiles, scoreOnVerifiedOnly: true },
        },
      });
      const service = createSubmissionService(store);

      await service.recalculateAllEventProgress('ev_empty');

      expect(store.readCounts.listTeamIds).toBe(1);
      expect(store.readCounts.boardScoringContext).toBe(0);
      expect(store.readCounts.listAllActiveEventSubmissions).toBe(0);
      expect(store.readCounts.listActiveTeamSubmissions).toBe(0);
      expect(store.readCounts.progressBatchWrites).toBe(0);
    });
  });

  describe('Live Revision Guard State Machine', () => {
    const makeSub = (now: number, notes: string | null = null): Submission =>
      prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        notes,
        existing: null,
        now,
      });

    it('hydrates allow_empty mode, ignores same-revision echoes, refreshes when clean, and guards when dirty', () => {
      const v1 = makeSub(1000, 'first');
      const v2 = prepareModerationAction({
        existing: v1,
        reviewer: modReviewer,
        contributingPlayerIds: ['discord_1'],
        contributingPlayers: ['Alice'],
        now: 2000,
      });
      const v3 = prepareModerationAction({
        existing: v2,
        reviewer: modReviewer,
        newStatus: 'needs_action',
        feedback: 'Check screenshot',
        completionTimePolicy: 'keep',
        now: 3000,
      });

      let state = createInitialLiveSubmissionGuardState('allow_empty');
      state = reduceLiveSubmissionGuard(state, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: v1,
      });
      expect(state.hydrated).toBe(true);
      expect(state.lastHydrationKind).toBe('initial');
      expect(state.hydrationVersion).toBe(1);
      expect(state.loadedRevision).toBe(getSubmissionRevision(v1));

      // Fallback snapshot after hydration is a no-op
      const afterFallback = reduceLiveSubmissionGuard(state, {
        type: 'receive_fallback_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: null,
      });
      expect(afterFallback).toBe(state);

      // Same-revision echo is a no-op
      const afterEcho = reduceLiveSubmissionGuard(state, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: v1,
      });
      expect(afterEcho).toBe(state);

      // Clean live refresh advances hydrationVersion
      state = reduceLiveSubmissionGuard(state, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: v2,
      });
      expect(state.lastHydrationKind).toBe('refresh');
      expect(state.hydrationVersion).toBe(2);
      expect(state.loadedRevision).toBe(getSubmissionRevision(v2));

      // Dirty guard prevents overwriting edits
      state = reduceLiveSubmissionGuard(state, { type: 'mark_dirty' });
      const prevVersion = state.hydrationVersion;
      state = reduceLiveSubmissionGuard(state, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: v3,
      });
      expect(state.hydrationVersion).toBe(prevVersion);
      expect(state.loadedRevision).toBe(getSubmissionRevision(v2));
      expect(state.remoteConflict?.actorName).toBe('HeadMod');
      expect(state.remoteConflict?.isRemoteRemoved).toBe(false);

      // Accepting remote loads v3 cleanly
      state = reduceLiveSubmissionGuard(state, { type: 'accept_remote' });
      expect(state.hydrationVersion).toBe(prevVersion + 1);
      expect(state.loadedRevision).toBe(getSubmissionRevision(v3));
      expect(state.isDirty).toBe(false);
      expect(state.remoteConflict).toBeNull();
    });

    it('handles remote removal cleanly vs dirty in allow_empty mode', () => {
      const v1 = makeSub(1000);
      let cleanState = createInitialLiveSubmissionGuardState('allow_empty');
      cleanState = reduceLiveSubmissionGuard(cleanState, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: v1,
      });
      cleanState = reduceLiveSubmissionGuard(cleanState, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: null,
      });
      expect(cleanState.loadedSubmission).toBeNull();
      expect(cleanState.loadedRevision).toBe('none');
      expect(cleanState.remoteConflict).toBeNull();
      expect(cleanState.lastHydrationKind).toBe('refresh');

      let dirtyState = createInitialLiveSubmissionGuardState('allow_empty');
      dirtyState = reduceLiveSubmissionGuard(dirtyState, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: v1,
      });
      dirtyState = reduceLiveSubmissionGuard(dirtyState, { type: 'mark_dirty' });
      dirtyState = reduceLiveSubmissionGuard(dirtyState, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: null,
      });
      expect(dirtyState.loadedSubmission?.id).toBe(v1.id);
      expect(dirtyState.remoteConflict?.isRemoteRemoved).toBe(true);

      // Load Latest resets dirty form to empty
      dirtyState = reduceLiveSubmissionGuard(dirtyState, { type: 'accept_remote' });
      expect(dirtyState.loadedSubmission).toBeNull();
      expect(dirtyState.loadedRevision).toBe('none');
      expect(dirtyState.isDirty).toBe(false);
      expect(dirtyState.remoteConflict).toBeNull();
    });

    it('waits for existing doc and preserves snapshot on remote archival in require_existing mode', () => {
      const v1 = makeSub(1000);
      const archived = prepareModerationAction({
        existing: v1,
        reviewer: modReviewer,
        archive: true,
        now: 2000,
      });

      let state = createInitialLiveSubmissionGuardState('require_existing');
      // Null before initial hydration waits without hydrating
      state = reduceLiveSubmissionGuard(state, {
        type: 'receive_snapshot',
        entityKey: v1.id,
        submission: null,
      });
      expect(state.hydrated).toBe(false);

      // Hydrate v1
      state = reduceLiveSubmissionGuard(state, {
        type: 'receive_snapshot',
        entityKey: v1.id,
        submission: v1,
      });
      expect(state.hydrated).toBe(true);

      // Remote removal (even when clean) keeps loadedSubmission intact and flags isRemotelyRemoved
      state = reduceLiveSubmissionGuard(state, {
        type: 'receive_snapshot',
        entityKey: v1.id,
        submission: null,
      });
      expect(state.loadedSubmission?.id).toBe(v1.id);
      expect(state.isRemotelyRemoved).toBe(true);
      expect(state.remoteConflict?.isRemoteRemoved).toBe(true);

      // accept_remote is a no-op when remotely removed in require_existing mode
      const afterAccept = reduceLiveSubmissionGuard(state, { type: 'accept_remote' });
      expect(afterAccept).toBe(state);

      // save_conflict carrying archived submission records actor name and marks remotely removed
      let conflictState = createInitialLiveSubmissionGuardState('require_existing');
      conflictState = reduceLiveSubmissionGuard(conflictState, {
        type: 'receive_snapshot',
        entityKey: v1.id,
        submission: v1,
      });
      conflictState = reduceLiveSubmissionGuard(conflictState, {
        type: 'save_conflict',
        latestSubmission: archived,
        actorName: 'HeadMod',
      });
      expect(conflictState.isRemotelyRemoved).toBe(true);
      expect(conflictState.remoteConflict?.actorName).toBe('HeadMod');
    });

    it('suppresses echo after commit_saved', () => {
      const v1 = makeSub(1000);
      const v2 = prepareModerationAction({
        existing: v1,
        reviewer: modReviewer,
        newStatus: 'verified',
        now: 2000,
      });

      let state = createInitialLiveSubmissionGuardState('allow_empty');
      state = reduceLiveSubmissionGuard(state, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: v1,
      });
      state = reduceLiveSubmissionGuard(state, { type: 'mark_dirty' });
      state = reduceLiveSubmissionGuard(state, { type: 'commit_saved', submission: v2 });
      expect(state.isDirty).toBe(false);
      expect(state.loadedRevision).toBe(getSubmissionRevision(v2));

      const afterEcho = reduceLiveSubmissionGuard(state, {
        type: 'receive_snapshot',
        entityKey: 'ev:team_a:T1',
        submission: v2,
      });
      expect(afterEcho).toBe(state);
    });
  });

  describe('ADR-0010 Audited completedAt Override & DateTime Helpers', () => {
    it('round-trips datetime-local strings in both UTC and Local mode with seconds precision', () => {
      const utcMs = Date.UTC(2027, 0, 29, 17, 5, 42);
      const utcStr = formatTimestampForDateTimeInput(utcMs, true);
      expect(utcStr).toBe('2027-01-29T17:05:42');
      expect(parseDateTimeInputToTimestamp(utcStr, true)).toBe(utcMs);
      expect(parseDateTimeInputToTimestamp('2027-01-29T17:05', true)).toBe(
        Date.UTC(2027, 0, 29, 17, 5, 0)
      );

      const localDate = new Date(2027, 0, 29, 17, 5, 42);
      const localStr = formatTimestampForDateTimeInput(localDate.getTime(), false);
      expect(localStr).toBe('2027-01-29T17:05:42');
      expect(parseDateTimeInputToTimestamp(localStr, false)).toBe(localDate.getTime());

      expect(formatTimestampForDateTimeInput(null, true)).toBe('');
      expect(parseDateTimeInputToTimestamp('', true)).toBeNull();
      expect(parseDateTimeInputToTimestamp('not-a-date', true)).toBeNull();
    });

    it('overrides completedAt on Admin Edit and Verify with audit diffs, and rejects drafts/invalid values', () => {
      const baseSub = prepareTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
        existing: null,
        now: 10000,
      });

      const discordTime = Date.UTC(2027, 0, 29, 6, 0, 0);
      const edited = prepareModerationAction({
        existing: baseSub,
        reviewer: modReviewer,
        completedAtOverride: discordTime,
        now: 20000,
      });
      expect(edited.completedAt).toBe(discordTime);
      expect(edited.status).toBe('submitted');
      const lastEntry = edited.history[edited.history.length - 1];
      expect(lastEntry.action).toBe('Admin Edit');
      expect(lastEntry.changes).toContainEqual({
        field: 'CompletedAt',
        from: new Date(10000).toISOString(),
        to: new Date(discordTime).toISOString(),
      });

      const verified = prepareModerationAction({
        existing: baseSub,
        reviewer: modReviewer,
        newStatus: 'verified',
        completedAtOverride: discordTime,
        now: 30000,
      });
      expect(verified.status).toBe('verified');
      expect(verified.completedAt).toBe(discordTime);

      expect(() =>
        prepareModerationAction({
          existing: baseSub,
          reviewer: modReviewer,
          newStatus: 'partially_complete',
          completedAtOverride: discordTime,
          now: 40000,
        })
      ).toThrow(SubmissionValidationError);

      expect(() =>
        prepareModerationAction({
          existing: baseSub,
          reviewer: modReviewer,
          completedAtOverride: -5,
          now: 40000,
        })
      ).toThrow(SubmissionValidationError);
    });

    it('propagates completedAtOverride into TeamProgress.lastCompletionTime via SubmissionService', async () => {
      const store = createInMemorySubmissionStore({
        teamIdsByEvent: { ev_test: ['team_a'] },
        scoringContextByEvent: {
          ev_test: {
            tiles: {
              T1: {
                id: 'T1',
                docId: 'T1',
                name: 'Tile 1',
                description: '',
                points: 10,
                shape: 'rectangle',
                polygonPoints: [],
                bounds: { x: 0, y: 0, width: 100, height: 100 },
                rotation: 0,
                prerequisites: [],
                overrides: null,
                iconUrl: null,
                wikiUrl: null,
                tier: 'hard',
                category: 'pvm',
                isCensored: false,
                customStyles: null,
              },
            },
            scoreOnVerifiedOnly: true,
          },
        },
      });
      const service = createSubmissionService(store, { now: () => 50000 });
      const sub = await service.saveTeamSubmission({
        ...baseTeamParams,
        targetStatus: 'submitted',
      });

      const earlierDiscordTs = 12345;
      await service.moderateSubmission({
        submissionId: sub.id,
        eventId: 'ev_test',
        reviewer: modReviewer,
        newStatus: 'verified',
        completedAtOverride: earlierDiscordTs,
        expectedRevision: getSubmissionRevision(sub),
      });

      const progress = store.getProgress('ev_test', 'team_a');
      expect(progress?.tileStates.T1.completedAt).toBe(earlierDiscordTs);
      expect(progress?.lastCompletionTime).toBe(earlierDiscordTs);
    });

    it('stores null (never undefined) for empty history entry notes on submit and approve', () => {
      const created = prepareTeamSubmission({
        ...baseTeamParams,
        notes: null,
        targetStatus: 'submitted',
        existing: null,
        now: 1000,
      });
      expect(created.history[0].notes).toBeNull();
      expect(Object.is(created.history[0].notes, undefined)).toBe(false);

      const approved = prepareModerationAction({
        existing: created,
        reviewer: modReviewer,
        newStatus: 'verified',
        feedback: null,
        now: 2000,
      });
      expect(approved.history[1].notes).toBeNull();
      expect(Object.is(approved.history[1].notes, undefined)).toBe(false);
    });

    it('prompts on submit when no contributors are selected and never auto-adds actor', () => {
      expect(shouldPromptMissingContributors('submitted', [])).toBe(true);
      expect(shouldPromptMissingContributors('partially_complete', [])).toBe(false);
      expect(shouldPromptMissingContributors('submitted', ['discord_1'])).toBe(false);
      expect(shouldPromptMissingContributors('partially_complete', ['discord_1'])).toBe(false);

      const roster: TeamRosterMember[] = [
        {
          uid: 'discord_1',
          discordId: '1',
          displayName: 'Alice',
          avatarUrl: null,
          isCaptain: true,
          hasLoggedIn: true,
          isLegacyAccount: false,
        },
      ];
      expect(
        resolveContributors([], roster, {
          actor: { uid: 'discord_1', displayName: 'Alice' },
          existing: null,
        })
      ).toEqual({ ids: [], names: [] });
    });

    it('recalculateTeamProgress updates only the target team without listing all event teams', async () => {
      const store = createInMemorySubmissionStore({
        teamIdsByEvent: { ev_1: ['team_a', 'team_b'] },
        scoringContextByEvent: {
          ev_1: {
            scoreOnVerifiedOnly: true,
            tiles: {
              T1: {
                id: 'T1',
                docId: '',
                name: 'Tile 1',
                description: '',
                points: 10,
                shape: 'rectangle',
                polygonPoints: [],
                bounds: { x: 0, y: 0, width: 100, height: 100 },
                rotation: 0,
                prerequisites: [],
                isCensored: false,
              },
            },
          },
        },
        submissions: [
          {
            id: 'sub_1',
            eventId: 'ev_1',
            tileId: 'T1',
            tileName: 'Tile 1',
            teamId: 'team_a',
            teamName: 'Team A',
            submittedBy: { uid: 'discord_1', discordId: '1', displayName: 'Alice' },
            contributingPlayerIds: ['discord_1'],
            contributingPlayers: ['Alice'],
            evidence: [{ id: 'ev1', label: 'Proof', url: 'https://i.imgur.com/test.png' }],
            evidenceUrl: 'https://i.imgur.com/test.png',
            notes: null,
            status: 'verified',
            adminFeedback: null,
            reviewedBy: { uid: 'discord_mod', discordId: '2', displayName: 'Mod' },
            reviewedAt: 200,
            submittedAt: 100,
            completedAt: 100,
            isArchived: false,
            history: [],
          },
        ],
      });
      const service = createSubmissionService(store, { now: () => 500 });
      const progress = await service.recalculateTeamProgress('ev_1', 'team_a');
      expect(progress.teamId).toBe('team_a');
      expect(progress.totalScore).toBe(10);
      expect(store.readCounts.listTeamIds).toBe(0);
      expect(store.readCounts.progressDocsWritten).toBe(1);
      expect(store.getProgress('ev_1', 'team_b')).toBeNull();
    });
  });

  describe('resolveModerationCompletedAtOverride & formatModerationFeedback', () => {
    it('suppresses completedAtOverride for drafts, unchanged values, reverts, and needs_action resets', () => {
      expect(
        resolveModerationCompletedAtOverride({
          existing: { status: 'partially_complete', completedAt: null },
          editedCompletedAtMs: 5000,
          targetStatus: 'verified',
        })
      ).toBeUndefined();

      expect(
        resolveModerationCompletedAtOverride({
          existing: { status: 'submitted', completedAt: 1000 },
          editedCompletedAtMs: 1000,
          targetStatus: 'verified',
        })
      ).toBeUndefined();

      expect(
        resolveModerationCompletedAtOverride({
          existing: { status: 'submitted', completedAt: 1000 },
          editedCompletedAtMs: 2000,
          targetStatus: 'partially_complete',
        })
      ).toBeUndefined();

      expect(
        resolveModerationCompletedAtOverride({
          existing: { status: 'submitted', completedAt: 1000 },
          editedCompletedAtMs: 2000,
          targetStatus: 'needs_action',
          completionTimePolicy: 'reset',
        })
      ).toBeUndefined();

      expect(
        resolveModerationCompletedAtOverride({
          existing: { status: 'submitted', completedAt: 1000 },
          editedCompletedAtMs: 2500,
          targetStatus: 'verified',
        })
      ).toBe(2500);

      expect(
        resolveModerationCompletedAtOverride({
          existing: { status: 'submitted', completedAt: 1000 },
          editedCompletedAtMs: 2500,
          targetStatus: 'needs_action',
          completionTimePolicy: 'keep',
        })
      ).toBe(2500);

      expect(
        resolveModerationCompletedAtOverride({
          existing: { status: 'verified', completedAt: 1000 },
          editedCompletedAtMs: 3000,
          targetStatus: undefined,
        })
      ).toBe(3000);

      expect(
        resolveModerationCompletedAtOverride({
          existing: { status: 'verified', completedAt: 1000 },
          editedCompletedAtMs: null,
          targetStatus: undefined,
        })
      ).toBeNull();
    });

    it('formats moderation feedback idempotently without double-prefixing preset labels', () => {
      const broken = MODERATION_FEEDBACK_PRESETS[0];

      expect(formatModerationFeedback(broken.id, '')).toEqual({
        preset: broken,
        feedback: broken.label,
      });

      expect(formatModerationFeedback(broken.id, '   ')).toEqual({
        preset: broken,
        feedback: broken.label,
      });

      expect(formatModerationFeedback(broken.id, '  Please re-upload on Imgur  ')).toEqual({
        preset: broken,
        feedback: `${broken.label}: Please re-upload on Imgur`,
      });

      expect(formatModerationFeedback(broken.id, broken.label)).toEqual({
        preset: broken,
        feedback: broken.label,
      });

      expect(
        formatModerationFeedback(broken.id, `  ${broken.label}: Already prefixed note  `)
      ).toEqual({
        preset: broken,
        feedback: `${broken.label}: Already prefixed note`,
      });

      expect(formatModerationFeedback('unknown_preset_id', 'Custom note')).toEqual({
        preset: broken,
        feedback: `${broken.label}: Custom note`,
      });
    });
  });
});
