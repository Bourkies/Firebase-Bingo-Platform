import React, { useMemo, useState, useEffect } from 'react';
import { Eye, Home, Lock } from 'lucide-react';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { navigate } from '../../stores/navigation';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { useEventSubscriptionScope } from '../../hooks/useEventSubscriptionScope';
import { resolveEventBoards } from '../../domain/conditions';
import {
  projectScoreboardView,
  resolveViewerUnlockedBoardIds,
} from '../../domain/visibilityProjection';
import { firestoreEventSessionGateway } from '../../services/firestore/eventSession';
import { ScoreboardView } from '../../components/scoreboard/ScoreboardView';
import type { StandingsSummaryDoc, TeamAccessDoc } from '../../types';

export const ScoreboardPage: React.FC = () => {
  const { eventId, config, tiles } = useEventStore();
  const {
    teams,
    teamProgress,
    adjustments: storeAdjustments,
    teamAccessByTeam,
    ensureTeamAccessSubscription,
  } = useTeamStore();
  const togglePrivilegedViewMode = useAuthStore((s) => s.togglePrivilegedViewMode);
  const policy = useEventAccessPolicy();
  const subscriptionScope = useEventSubscriptionScope();

  const isTeamLockedToOwn = policy.scoreboard.isTeamLockedToOwn;
  const isStandingsOnly = policy.scoreboard.isStandingsOnly;
  const userTeamId = policy.userTeamId;

  const boards = useMemo(
    () => resolveEventBoards(config.boards, config.boardTitle || 'Main Board'),
    [config.boards, config.boardTitle]
  );
  const isMultiBoard = boards.length > 1;

  const [selectedFilterTeam, setSelectedFilterTeam] = useState<string>('all');
  const [standingsSummary, setStandingsSummary] = useState<StandingsSummaryDoc | null>(null);

  useEffect(() => {
    if (isTeamLockedToOwn && !isStandingsOnly) {
      setSelectedFilterTeam(userTeamId || '');
    } else {
      setSelectedFilterTeam((prev) => prev || 'all');
    }
  }, [isTeamLockedToOwn, isStandingsOnly, userTeamId]);

  const canSubscribeScoreboardData =
    subscriptionScope.canReadProtectedBoardData &&
    policy.scoreboard.blockedReason === null;

  const needsOwnTeamAccess =
    (isMultiBoard ||
      (isStandingsOnly &&
        policy.scoreboard.visibilityConfig.standingsScope === 'top_3')) &&
    policy.scoreboard.blockedReason === null &&
    subscriptionScope.canSubscribeTeamAccess(userTeamId) &&
    !policy.board.canBypassBoardLocks &&
    !policy.isArchived;

  useEffect(() => {
    if (!needsOwnTeamAccess || !userTeamId) return;
    ensureTeamAccessSubscription(eventId, userTeamId, subscriptionScope.listenerScopeKey);
  }, [
    needsOwnTeamAccess,
    userTeamId,
    eventId,
    subscriptionScope.listenerScopeKey,
    ensureTeamAccessSubscription,
  ]);

  const ownTeamAccess: TeamAccessDoc | null =
    needsOwnTeamAccess && userTeamId ? (teamAccessByTeam[userTeamId] ?? null) : null;

  const viewerUnlockedBoardIds = useMemo(
    () =>
      resolveViewerUnlockedBoardIds({
        boards,
        unmaskAll: policy.board.canBypassBoardLocks || policy.isArchived,
        ownTeamAccess,
        ownProgressUnlockedBoardIds: userTeamId
          ? (teamProgress[userTeamId]?.unlockedBoardIds ?? null)
          : null,
      }),
    [boards, policy.board.canBypassBoardLocks, policy.isArchived, ownTeamAccess, userTeamId, teamProgress]
  );

  const canSubscribeSummary = subscriptionScope.canSubscribeStandingsSummary({
    isStandingsOnly,
    isScoreboardUnblocked: policy.scoreboard.blockedReason === null,
  });

  // Subscribe to 1-read spoiler-free standings summary in Standings Only mode
  useEffect(() => {
    if (!canSubscribeSummary || !firestoreEventSessionGateway.subscribeStandingsSummary) {
      setStandingsSummary(null);
      return;
    }
    const unsub = firestoreEventSessionGateway.subscribeStandingsSummary(
      eventId,
      (summary) => setStandingsSummary(summary),
      () => setStandingsSummary(null)
    );
    return () => unsub();
  }, [canSubscribeSummary, eventId]);

  const projection = useMemo(
    () =>
      projectScoreboardView({
        eventId,
        policy,
        config,
        boards,
        teams,
        teamProgress,
        tiles,
        adjustments: canSubscribeScoreboardData ? storeAdjustments : [],
        standingsSummary,
        ownTeamAccess,
        viewerUnlockedBoardIds,
        selectedFilterTeam,
        activityLimit: 40,
      }),
    [
      eventId,
      policy,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      canSubscribeScoreboardData,
      storeAdjustments,
      standingsSummary,
      ownTeamAccess,
      viewerUnlockedBoardIds,
      selectedFilterTeam,
    ]
  );

  // Direct-access gate for Draft or Hidden Archived events (non-staff)
  if (policy.eventAccess.isBlocked) {
    const isDraft = policy.eventAccess.blockedReason === 'draft';
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '720px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3rem 2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.85rem',
          }}
        >
          <Lock size={40} color="var(--text-muted)" />
          <h2 style={{ margin: 0 }}>
            {isDraft ? 'Event Not Published Yet' : 'Archived Event Hidden'}
          </h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            {isDraft
              ? 'This bingo event is still a draft and only accessible to assigned event staff.'
              : 'This archived bingo event has been hidden from public viewing by its organizers.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
            <Home size={15} />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  // Setup / Censored / Disabled / Auth Required Guards
  if (policy.scoreboard.blockedReason !== null) {
    const reason = policy.scoreboard.blockedReason;
    const blockedTitle =
      reason === 'setup_mode'
        ? 'Event Under Preparation'
        : reason === 'censored'
          ? 'Event Not Started'
          : reason === 'auth_required'
            ? 'Event Members Only'
            : 'Scoreboard Unavailable';
    const blockedMessage =
      reason === 'disabled'
        ? 'The event administrator has disabled the overview page.'
        : reason === 'auth_required'
          ? 'Sign in with Discord as a registered member of this event to view the scoreboard.'
          : 'The scoreboard and activity feed are hidden until the event begins.';
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3rem 2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <Lock size={40} color="var(--warning)" />
          <h2 style={{ margin: 0 }}>{blockedTitle}</h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{blockedMessage}</p>
          {policy.scoreboard.canBypassGatesWithGodView && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={togglePrivilegedViewMode}
            >
              <Eye size={16} />
              <span>Switch to God View</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1450px', margin: '0 auto', width: '100%' }}>
      <ScoreboardView
        eventId={eventId}
        policy={policy}
        projection={projection}
        teams={teams}
        selectedFilterTeam={selectedFilterTeam}
        onFilterTeamChange={setSelectedFilterTeam}
      />
    </div>
  );
};
