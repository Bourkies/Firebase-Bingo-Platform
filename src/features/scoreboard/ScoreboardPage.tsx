import React, { useMemo, useState, useEffect } from 'react';
import { Eye, Home, Lock } from 'lucide-react';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { navigate } from '../../stores/navigation';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { useActiveEventMember } from '../../hooks/useActiveEventMember';
import { useEventSubscriptionScope } from '../../hooks/useEventSubscriptionScope';
import { resolveEventBoards } from '../../domain/conditions';
import {
  projectScoreboardView,
  resolveViewerUnlockedBoardIds,
} from '../../domain/visibilityProjection';
import { firestoreEventSessionGateway } from '../../services/firestore/eventSession';
import { ScoreboardView } from '../../components/scoreboard/ScoreboardView';
import type { BoardActivityDoc, StandingsSummaryDoc, TeamAccessDoc } from '../../types';

export const ScoreboardPage: React.FC = () => {
  const {
    eventId,
    config,
    tiles,
    boardDocsById,
    ensureBoardDocSubscription,
  } = useEventStore();
  const {
    teams,
    teamProgress,
    adjustments: storeAdjustments,
    teamAccessByTeam,
    ensureTeamAccessSubscription,
  } = useTeamStore();
  const togglePrivilegedViewMode = useAuthStore((s) => s.togglePrivilegedViewMode);
  const policy = useEventAccessPolicy();
  const activeEventMember = useActiveEventMember();
  const subscriptionScope = useEventSubscriptionScope();

  const isTeamLockedToOwn = policy.scoreboard.isTeamLockedToOwn;
  const isStandingsOnly = policy.scoreboard.isStandingsOnly;
  const userTeamId = policy.userTeamId;
  const callerTeamId = activeEventMember?.teamId ?? null;

  const boards = useMemo(
    () => resolveEventBoards(config.boards, config.boardTitle || 'Main Board'),
    [config.boards, config.boardTitle]
  );
  const isMultiBoard = boards.length > 1;

  const [selectedFilterTeam, setSelectedFilterTeam] = useState<string>('all');
  const [standingsSummary, setStandingsSummary] = useState<StandingsSummaryDoc | null>(null);
  const [boardActivityById, setBoardActivityById] = useState<
    Record<string, BoardActivityDoc | null>
  >({});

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
    !policy.board.canBypassBoardLocks &&
    !policy.isArchived;

  const shouldSubUserTeamAccess =
    needsOwnTeamAccess &&
    Boolean(userTeamId) &&
    subscriptionScope.canSubscribeTeamAccess(userTeamId);
  const shouldSubCallerTeamAccess =
    needsOwnTeamAccess &&
    Boolean(callerTeamId) &&
    callerTeamId !== userTeamId &&
    subscriptionScope.canSubscribeTeamAccess(callerTeamId);

  useEffect(() => {
    if (shouldSubUserTeamAccess && userTeamId) {
      ensureTeamAccessSubscription(eventId, userTeamId, subscriptionScope.listenerScopeKey);
    }
    if (shouldSubCallerTeamAccess && callerTeamId) {
      ensureTeamAccessSubscription(eventId, callerTeamId, subscriptionScope.listenerScopeKey);
    }
  }, [
    shouldSubUserTeamAccess,
    shouldSubCallerTeamAccess,
    userTeamId,
    callerTeamId,
    eventId,
    subscriptionScope.listenerScopeKey,
    ensureTeamAccessSubscription,
  ]);

  const ownTeamAccess: TeamAccessDoc | null =
    shouldSubUserTeamAccess && userTeamId ? (teamAccessByTeam[userTeamId] ?? null) : null;

  const callerUnlockedBoardIds = useMemo(() => {
    if (!callerTeamId) return [] as string[];
    return (
      teamAccessByTeam[callerTeamId]?.unlockedBoardIds ??
      teamProgress[callerTeamId]?.unlockedBoardIds ??
      []
    );
  }, [callerTeamId, teamAccessByTeam, teamProgress]);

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

  // Mirror firestore.rules: subscribe to unlocked per-board docs so ActivityTileTooltip has
  // real descriptions, bonus flags, and identity icons on unlocked non-starter boards.
  const readableBoardIdsKey = useMemo(() => {
    if (!isMultiBoard || policy.scoreboard.blockedReason !== null) return '';
    return boards
      .filter((b) => {
        const isPublicStarter =
          b.order === 0 && (!b.unlockConditions || b.unlockConditions.length === 0);
        const isUnlockedForCaller =
          subscriptionScope.isStaff ||
          isPublicStarter ||
          callerUnlockedBoardIds.includes(b.id);
        return subscriptionScope.canSubscribeBoardDoc(b.id, isUnlockedForCaller);
      })
      .map((b) => b.id)
      .join(',');
  }, [
    isMultiBoard,
    policy.scoreboard.blockedReason,
    boards,
    subscriptionScope,
    callerUnlockedBoardIds,
  ]);

  useEffect(() => {
    if (!readableBoardIdsKey) return;
    for (const boardId of readableBoardIdsKey.split(',')) {
      if (boardId) {
        ensureBoardDocSubscription(eventId, boardId, subscriptionScope.listenerScopeKey);
      }
    }
  }, [
    readableBoardIdsKey,
    eventId,
    subscriptionScope.listenerScopeKey,
    ensureBoardDocSubscription,
  ]);

  const mergedTiles = useMemo(() => {
    if (!isMultiBoard) return tiles;
    const merged = { ...tiles };
    for (const b of boards) {
      const doc = boardDocsById[b.id];
      if (doc?.tiles) {
        Object.assign(merged, doc.tiles);
      }
    }
    return merged;
  }, [isMultiBoard, tiles, boards, boardDocsById]);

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

  // Subscribe to spoiler-gated per-board activity & timeline ONLY for non-starter boards
  // unlocked by BOTH the real authenticated caller (rules gate) AND the viewed team.
  const targetActivityBoardIdsKey = useMemo(() => {
    if (
      !isStandingsOnly ||
      !isMultiBoard ||
      !policy.scoreboard.visibilityConfig.maskLockedBoardActivity ||
      !policy.scoreboard.visibilityConfig.showRivalStage ||
      policy.scoreboard.blockedReason !== null ||
      !firestoreEventSessionGateway.subscribeBoardActivity
    ) {
      return '';
    }
    return boards
      .filter((b) => {
        const isStarter =
          b.order === 0 || !b.unlockConditions || b.unlockConditions.length === 0;
        if (isStarter) return false;
        if (!viewerUnlockedBoardIds.has(b.id)) return false;
        const isUnlockedForCaller =
          subscriptionScope.isStaff || callerUnlockedBoardIds.includes(b.id);
        return subscriptionScope.canSubscribeBoardActivity({
          boardId: b.id,
          isStandingsOnly,
          isScoreboardUnblocked: true,
          isUnlockedForCaller,
        });
      })
      .map((b) => b.id)
      .sort()
      .join(',');
  }, [
    isStandingsOnly,
    isMultiBoard,
    policy.scoreboard.visibilityConfig.maskLockedBoardActivity,
    policy.scoreboard.visibilityConfig.showRivalStage,
    policy.scoreboard.blockedReason,
    boards,
    viewerUnlockedBoardIds,
    subscriptionScope,
    callerUnlockedBoardIds,
  ]);

  useEffect(() => {
    const subscribeBoardActivity = firestoreEventSessionGateway.subscribeBoardActivity;
    if (!targetActivityBoardIdsKey || !subscribeBoardActivity) {
      setBoardActivityById({});
      return;
    }

    const targetIds = targetActivityBoardIdsKey.split(',').filter(Boolean);
    const targetSet = new Set(targetIds);
    setBoardActivityById((prev) => {
      const next: Record<string, BoardActivityDoc | null> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (targetSet.has(k)) next[k] = v;
      }
      return next;
    });

    const unsubs = targetIds.map((boardId) =>
      subscribeBoardActivity(
        eventId,
        boardId,
        (doc) => {
          setBoardActivityById((prev) => ({
            ...prev,
            [boardId]: doc,
          }));
        },
        () => {
          setBoardActivityById((prev) => {
            if (!(boardId in prev)) return prev;
            const next = { ...prev };
            delete next[boardId];
            return next;
          });
        }
      )
    );

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [eventId, targetActivityBoardIdsKey, subscriptionScope.listenerScopeKey]);

  const projection = useMemo(
    () =>
      projectScoreboardView({
        eventId,
        policy,
        config,
        boards,
        teams,
        teamProgress,
        tiles: mergedTiles,
        adjustments: canSubscribeScoreboardData ? storeAdjustments : [],
        standingsSummary,
        boardActivityById,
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
      mergedTiles,
      canSubscribeScoreboardData,
      storeAdjustments,
      standingsSummary,
      boardActivityById,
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
