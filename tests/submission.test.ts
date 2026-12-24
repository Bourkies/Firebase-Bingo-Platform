import { describe, it, expect } from 'vitest';
import {
  canEditTeamSubmission,
  cleanEvidenceItems,
  computeSubmissionDiffs,
  filterAndSortReviewQueue,
  getSubmissionLastActorName,
  getSubmissionLastEditedAt,
  getSubmissionRevision,
  isSelfTeamReview,
  MODERATION_FEEDBACK_PRESETS,
  prepareModerationAction,
  prepareTeamSubmission,
  resolveContributors,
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

    it('checks team edit permissions and self-team review warnings', () => {
      expect(
        canEditTeamSubmission({
          isArchived: false,
          isOffline: false,
          status: 'submitted',
          isAuthenticated: true,
          isMyTeam: true,
          isMod: false,
          isGodView: false,
        })
      ).toBe(true);
      expect(
        canEditTeamSubmission({
          isArchived: false,
          isOffline: false,
          status: 'verified',
          isAuthenticated: true,
          isMyTeam: true,
          isMod: true,
          isGodView: true,
        })
      ).toBe(false);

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
});
