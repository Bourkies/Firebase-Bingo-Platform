import { describe, it, expect } from 'vitest';
import {
  buildSubmissionArchivePatch,
  createInMemoryProgressResetStore,
  createProgressResetService,
  planEventProgressReset,
  planTeamProgressReset,
} from '../src/domain/progressReset';
import type { ScoreAdjustment, Submission } from '../src/types';

const actor = {
  uid: 'discord_100000000000000001',
  discordId: '100000000000000001',
  displayName: 'EventBoss',
};

const makeSubmission = (overrides: Partial<Submission> = {}): Submission => ({
  id: 'sub_1',
  eventId: 'ev_1',
  tileId: 'P1',
  tileName: 'Tile 1',
  teamId: 'team_a',
  teamName: 'Alpha',
  submittedBy: {
    uid: 'discord_200000000000000001',
    discordId: '200000000000000001',
    displayName: 'Player1',
    avatarUrl: null,
  },
  contributingPlayerIds: ['discord_200000000000000001'],
  contributingPlayers: ['Player1'],
  evidence: [{ id: 'ev_1', label: 'Drop', url: 'https://i.imgur.com/test.png' }],
  evidenceUrl: 'https://i.imgur.com/test.png',
  notes: null,
  status: 'verified',
  adminFeedback: null,
  reviewedBy: null,
  reviewedAt: null,
  submittedAt: 1000,
  completedAt: 1000,
  isArchived: false,
  history: [],
  ...overrides,
});

const makeAdjustment = (overrides: Partial<ScoreAdjustment> = {}): ScoreAdjustment => ({
  id: 'adj_1',
  eventId: 'ev_1',
  teamId: 'team_a',
  scope: 'event',
  boardId: null,
  delta: 5,
  reason: 'Test bonus',
  actorUid: actor.uid,
  actorName: actor.displayName,
  createdAt: 1000,
  isRevoked: false,
  revokedAt: null,
  revokedByUid: null,
  revokedByName: null,
  revokeReason: null,
  ...overrides,
});

describe('progressReset domain module', () => {
  it('caps archived submission history at 100 entries', () => {
    const history = Array.from({ length: 100 }, (_, i) => ({
      action: `Entry ${i}`,
      actorId: '123',
      actorName: 'Mod',
      timestamp: i,
    }));
    const patch = buildSubmissionArchivePatch(
      makeSubmission({ history }),
      actor,
      'Archived (Team Reset)',
      'Reset test',
      5000
    );
    expect(patch.history).toHaveLength(100);
    expect(patch.history[99].action).toBe('Archived (Team Reset)');
    expect(patch.history[0].action).toBe('Entry 1');
  });

  it('resets a single team in archive mode without mutating already-archived records or other teams', async () => {
    const store = createInMemoryProgressResetStore({
      eventStatus: 'active',
      submissions: [
        makeSubmission({ id: 'a_active', teamId: 'team_a', isArchived: false }),
        makeSubmission({ id: 'a_arch', teamId: 'team_a', isArchived: true }),
        makeSubmission({ id: 'b_active', teamId: 'team_b', isArchived: false }),
      ],
      adjustments: [
        makeAdjustment({ id: 'adj_a', teamId: 'team_a', isRevoked: false }),
        makeAdjustment({ id: 'adj_a_rev', teamId: 'team_a', isRevoked: true }),
        makeAdjustment({ id: 'adj_b', teamId: 'team_b', isRevoked: false }),
      ],
      progressTeamIds: ['team_a', 'team_b'],
      teamAccessTeamIds: ['team_a', 'team_b'],
      hasStandingsSummary: true,
    });
    const svc = createProgressResetService(store, () => 9000);

    const summary = await svc.resetTeamProgress({
      eventId: 'ev_1',
      teamId: 'team_a',
      mode: 'archive',
      actor,
    });

    expect(summary).toEqual({
      mode: 'archive',
      submissionsAffected: 1,
      adjustmentsDeleted: 0,
      adjustmentsRevoked: 1,
      progressCleared: 1,
      teamAccessCleared: 1,
      standingsCleared: false,
    });
    expect(store.state.submissions.get('a_active')?.isArchived).toBe(true);
    expect(store.state.submissions.get('a_active')?.history).toHaveLength(1);
    expect(store.state.submissions.get('a_arch')?.history).toHaveLength(0);
    expect(store.state.submissions.get('b_active')?.isArchived).toBe(false);
    expect(store.state.adjustments.get('adj_a')?.isRevoked).toBe(true);
    expect(store.state.adjustments.get('adj_b')?.isRevoked).toBe(false);
    expect(store.state.progressTeamIds.has('team_a')).toBe(false);
    expect(store.state.progressTeamIds.has('team_b')).toBe(true);
    expect(store.state.teamAccessTeamIds.has('team_a')).toBe(false);
    expect(store.state.teamAccessTeamIds.has('team_b')).toBe(true);
    expect(store.state.hasStandingsSummary).toBe(true);
  });

  it('hard-deletes adjustments on team reset in draft, but revokes them on active events', async () => {
    const activeStore = createInMemoryProgressResetStore({
      eventStatus: 'active',
      submissions: [makeSubmission({ id: 'a1', teamId: 'team_a' })],
      adjustments: [makeAdjustment({ id: 'adj1', teamId: 'team_a', isRevoked: false })],
      progressTeamIds: ['team_a'],
      teamAccessTeamIds: ['team_a'],
    });
    const activeSummary = await createProgressResetService(activeStore, () => 2000).resetTeamProgress({
      eventId: 'ev_1',
      teamId: 'team_a',
      mode: 'hard_delete',
      actor,
    });
    expect(activeSummary.submissionsAffected).toBe(1);
    expect(activeSummary.adjustmentsDeleted).toBe(0);
    expect(activeSummary.adjustmentsRevoked).toBe(1);
    expect(activeStore.state.submissions.size).toBe(0);
    expect(activeStore.state.adjustments.get('adj1')?.isRevoked).toBe(true);

    const draftStore = createInMemoryProgressResetStore({
      eventStatus: 'draft',
      submissions: [makeSubmission({ id: 'a1', teamId: 'team_a' })],
      adjustments: [makeAdjustment({ id: 'adj1', teamId: 'team_a', isRevoked: false })],
      progressTeamIds: ['team_a'],
      teamAccessTeamIds: ['team_a'],
    });
    const draftSummary = await createProgressResetService(draftStore, () => 2000).resetTeamProgress({
      eventId: 'ev_1',
      teamId: 'team_a',
      mode: 'hard_delete',
      actor,
    });
    expect(draftSummary.submissionsAffected).toBe(1);
    expect(draftSummary.adjustmentsDeleted).toBe(1);
    expect(draftSummary.adjustmentsRevoked).toBe(0);
    expect(draftStore.state.submissions.size).toBe(0);
    expect(draftStore.state.adjustments.size).toBe(0);
  });

  it('blocks team reset on archived events and blocks whole-event reset outside draft', async () => {
    expect(() =>
      planTeamProgressReset({
        teamId: 'team_a',
        eventStatus: 'archived',
        mode: 'archive',
        actor,
        submissions: [],
        adjustments: [],
      })
    ).toThrow(/archived/i);

    expect(() =>
      planEventProgressReset({
        eventStatus: 'active',
        mode: 'hard_delete',
        actor,
        submissions: [],
        adjustments: [],
        progressTeamIds: [],
        teamAccessTeamIds: [],
      })
    ).toThrow(/draft/i);

    const activeStore = createInMemoryProgressResetStore({ eventStatus: 'active' });
    await expect(
      createProgressResetService(activeStore).resetEventProgress({
        eventId: 'ev_1',
        mode: 'archive',
        actor,
      })
    ).rejects.toThrow(/draft/i);
  });

  it('resets whole draft event cleanly in both archive and hard_delete modes', async () => {
    const hardStore = createInMemoryProgressResetStore({
      eventStatus: 'draft',
      submissions: [
        makeSubmission({ id: 's1', teamId: 'team_a' }),
        makeSubmission({ id: 's2', teamId: 'team_b', isArchived: true }),
      ],
      adjustments: [makeAdjustment({ id: 'adj1', teamId: 'team_a' })],
      progressTeamIds: ['team_a', 'team_b'],
      teamAccessTeamIds: ['team_a', 'team_b'],
      hasStandingsSummary: true,
    });

    const hardSummary = await createProgressResetService(hardStore, () => 4000).resetEventProgress({
      eventId: 'ev_1',
      mode: 'hard_delete',
      actor,
    });

    expect(hardSummary).toEqual({
      mode: 'hard_delete',
      submissionsAffected: 2,
      adjustmentsDeleted: 1,
      adjustmentsRevoked: 0,
      progressCleared: 2,
      teamAccessCleared: 2,
      standingsCleared: true,
    });
    expect(hardStore.state.submissions.size).toBe(0);
    expect(hardStore.state.adjustments.size).toBe(0);
    expect(hardStore.state.progressTeamIds.size).toBe(0);
    expect(hardStore.state.teamAccessTeamIds.size).toBe(0);
    expect(hardStore.state.hasStandingsSummary).toBe(false);

    const archiveStore = createInMemoryProgressResetStore({
      eventStatus: 'draft',
      submissions: [makeSubmission({ id: 's1', teamId: 'team_a', isArchived: false })],
      adjustments: [makeAdjustment({ id: 'adj1', teamId: 'team_a', isRevoked: false })],
      progressTeamIds: ['team_a'],
      teamAccessTeamIds: ['team_a'],
      hasStandingsSummary: true,
    });

    const archiveSummary = await createProgressResetService(
      archiveStore,
      () => 5000
    ).resetEventProgress({
      eventId: 'ev_1',
      mode: 'archive',
      actor,
    });

    expect(archiveSummary.submissionsAffected).toBe(1);
    expect(archiveSummary.adjustmentsRevoked).toBe(1);
    expect(archiveSummary.standingsCleared).toBe(true);
    expect(archiveStore.state.submissions.get('s1')?.isArchived).toBe(true);
    expect(archiveStore.state.adjustments.get('adj1')?.isRevoked).toBe(true);
    expect(archiveStore.state.progressTeamIds.size).toBe(0);
    expect(archiveStore.state.teamAccessTeamIds.size).toBe(0);
    expect(archiveStore.state.hasStandingsSummary).toBe(false);
  });
});
