import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import {
  Trophy,
  Medal,
  Award,
  TrendingUp,
  Clock,
  Flame,
  Lock,
  Eye,
  AlertTriangle,
  Home,
  Flag,
  Scale,
} from 'lucide-react';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { navigate } from '../../stores/navigation';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import {
  getDefaultSlotLabel,
  rankingConfigUsesMetric,
  redactStandingsSummaryForVisibility,
  resolveBoardProgressTarget,
  resolveEffectiveRankingConfig,
  resolveEventBoards,
  resolveShowBoardPoints,
  resolveShowTotalPoints,
  resolveUseTilePoints,
} from '../../domain/conditions';
import {
  buildRosterOnlyTeamScorecard,
  buildScoreboard,
  buildStandingsSummary,
} from '../../domain/scoring';
import { resolveTeamColors } from '../../domain/teamColors';
import { subscribeAdjustments } from '../../services/firestore/adjustments';
import { subscribeTeamAccessDoc } from '../../services/firestore/board';
import { firestoreEventSessionGateway } from '../../services/firestore/eventSession';
import { TeamIcon } from '../../components/ui/TeamSwatch';
import { TeamHoverTooltip } from '../../components/scoreboard/TeamHoverTooltip';
import { TeamScorecardModal } from '../../components/scoreboard/TeamScorecardModal';
import { TileIdentityEmblem } from '../../components/board/TileIdentityEmblem';
import {
  ScoreboardProgressChart,
  computeScoreboardChartDimensions,
  buildChartTimeTicks,
  type ScoreboardChartTick,
} from '../../components/scoreboard/ScoreboardProgressChart';
import { computeTooltipCoords } from '../../components/board/BoardTileTooltip';
import type {
  ScoreAdjustment,
  ScoringMode,
  StandingsSummaryDoc,
  TeamAccessDoc,
} from '../../types';

export { computeScoreboardChartDimensions, buildChartTimeTicks, type ScoreboardChartTick };

export const ScoreboardPage: React.FC = () => {
  const { eventId, config, isLoaded: isEventLoaded, tiles } = useEventStore();
  const { teams, teamProgress } = useTeamStore();
  const togglePrivilegedViewMode = useAuthStore((s) => s.togglePrivilegedViewMode);
  const policy = useEventAccessPolicy();

  const isTeamLockedToOwn = policy.scoreboard.isTeamLockedToOwn;
  const isStandingsOnly = policy.scoreboard.isStandingsOnly;
  const userTeamId = policy.userTeamId;
  const scoringMode: ScoringMode = config.scoringMode ?? 'total_points';
  const useTilePoints = resolveUseTilePoints(config);
  const hidePoints = !useTilePoints;
  const effectiveRanking = useMemo(
    () => resolveEffectiveRankingConfig(config),
    [config]
  );
  const hasCustomRanking = Boolean(config.rankingConfig);
  const hasTileProgression = rankingConfigUsesMetric(
    effectiveRanking,
    'tile_progression'
  );
  const hasBoardProgression = rankingConfigUsesMetric(
    effectiveRanking,
    'board_progression'
  );
  const isRaceMode = scoringMode === 'board_race' || hasBoardProgression;
  const hasMixedCriteria = useMemo(() => {
    const metrics = new Set(
      [...effectiveRanking.slots, effectiveRanking.remainingRule].map((s) =>
        s.metric === 'total_points' && !useTilePoints ? 'tile_count' : s.metric
      )
    );
    return metrics.size > 1;
  }, [effectiveRanking, useTilePoints]);

  const [selectedScorecardTeamId, setSelectedScorecardTeamId] = useState<string | null>(null);
  const [hoveredScorecardTeamId, setHoveredScorecardTeamId] = useState<string | null>(null);
  const teamTooltipRef = useRef<HTMLDivElement | null>(null);
  const teamPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const positionTeamTooltip = useCallback((clientX: number, clientY: number) => {
    teamPointerRef.current = { x: clientX, y: clientY };
    const el = teamTooltipRef.current;
    if (!el) return;
    const coords = computeTooltipCoords(
      clientX,
      clientY,
      el.offsetWidth,
      el.offsetHeight,
      window.innerWidth,
      window.innerHeight
    );
    el.style.left = `${coords.left}px`;
    el.style.top = `${coords.top}px`;
  }, []);

  useEffect(() => {
    setSelectedScorecardTeamId(null);
    setHoveredScorecardTeamId(null);
  }, [eventId]);

  const boards = useMemo(
    () => resolveEventBoards(config.boards, config.boardTitle || 'Main Board'),
    [config.boards, config.boardTitle]
  );
  const isMultiBoard = boards.length > 1;
  const showBoardPoints = resolveShowBoardPoints(config, isMultiBoard);
  const showTotalPoints = resolveShowTotalPoints(config, isMultiBoard);
  const hideTotalPoints = !showTotalPoints;
  const boardById = useMemo(
    () => new Map(boards.map((b) => [b.id, b])),
    [boards]
  );
  const boardTargetsById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolveBoardProgressTarget>>();
    for (const b of boards) {
      map.set(
        b.id,
        resolveBoardProgressTarget({
          boardId: b.id,
          boards,
          raceFinishConditions: config.raceFinishConditions,
          tiles,
          useTilePoints,
        })
      );
    }
    return map;
  }, [boards, config.raceFinishConditions, tiles, useTilePoints]);

  const [selectedFilterTeam, setSelectedFilterTeam] = useState<string>('all');
  const [standingsSummary, setStandingsSummary] = useState<StandingsSummaryDoc | null>(null);
  const [adjustments, setAdjustments] = useState<ScoreAdjustment[]>([]);
  const [ownTeamAccess, setOwnTeamAccess] = useState<TeamAccessDoc | null>(null);

  useEffect(() => {
    if (isTeamLockedToOwn && !isStandingsOnly) {
      setSelectedFilterTeam(userTeamId || '');
    } else {
      setSelectedFilterTeam((prev) => prev || 'all');
    }
  }, [isTeamLockedToOwn, isStandingsOnly, userTeamId]);

  const canSubscribeScoreboardData =
    isEventLoaded &&
    !policy.eventAccess.isBlocked &&
    policy.scoreboard.blockedReason === null;

  // Subscribe to own team's `teamAccess` so Scoreboard masks `hideTitleUntilUnlocked` boards
  // the viewer's team has not unlocked yet.
  useEffect(() => {
    if (
      !canSubscribeScoreboardData ||
      !isMultiBoard ||
      !userTeamId ||
      policy.isEffectiveGodView ||
      policy.isArchived
    ) {
      setOwnTeamAccess(null);
      return;
    }
    const unsub = subscribeTeamAccessDoc(
      eventId,
      userTeamId,
      (doc) => setOwnTeamAccess(doc),
      () => setOwnTeamAccess(null)
    );
    return () => unsub();
  }, [
    canSubscribeScoreboardData,
    isMultiBoard,
    userTeamId,
    policy.isEffectiveGodView,
    policy.isArchived,
    eventId,
  ]);

  const viewerUnlockedBoardIds = useMemo(() => {
    const ids = new Set<string>();
    if (policy.isEffectiveGodView || policy.isArchived) {
      for (const b of boards) ids.add(b.id);
      return ids;
    }
    for (const b of boards) {
      if (!b.unlockConditions || b.unlockConditions.length === 0) {
        ids.add(b.id);
      }
    }
    for (const id of ownTeamAccess?.unlockedBoardIds ?? []) {
      ids.add(id);
    }
    if (userTeamId && teamProgress[userTeamId]?.unlockedBoardIds) {
      for (const id of teamProgress[userTeamId].unlockedBoardIds ?? []) {
        ids.add(id);
      }
    }
    return ids;
  }, [policy.isEffectiveGodView, policy.isArchived, boards, ownTeamAccess, userTeamId, teamProgress]);

  const formatSafeBoardLabel = (boardId: string | null | undefined): string | null => {
    if (!boardId) return null;
    const b = boardById.get(boardId);
    if (!b) return boardId;
    if (b.hideTitleUntilUnlocked && !viewerUnlockedBoardIds.has(boardId)) {
      return `Board ${b.order + 1}`;
    }
    return b.title || b.id;
  };

  const formatBoardPoints = (
    boardId: string | null | undefined,
    score: number
  ): string => {
    if (boardId && viewerUnlockedBoardIds.has(boardId)) {
      const target = boardTargetsById.get(boardId);
      if (target?.kind === 'points') {
        return `${score} / ${target.target}`;
      }
    }
    return `${score}`;
  };

  const vis = policy.scoreboard.visibilityConfig;

  // Subscribe to 1-read spoiler-free standings summary in Standings Only mode
  useEffect(() => {
    if (
      !canSubscribeScoreboardData ||
      !isStandingsOnly ||
      !firestoreEventSessionGateway.subscribeStandingsSummary
    ) {
      setStandingsSummary(null);
      return;
    }
    const unsub = firestoreEventSessionGateway.subscribeStandingsSummary(
      eventId,
      (summary) => setStandingsSummary(summary),
      () => setStandingsSummary(null)
    );
    return () => unsub();
  }, [canSubscribeScoreboardData, isStandingsOnly, eventId]);

  // Subscribe to active score adjustments (also kept active in Standings-Only View As preview for accurate Draft fallback)
  const hasStaffFirestoreAccess = policy.isEventMod || policy.preview.realIsEventMod;
  useEffect(() => {
    if (!canSubscribeScoreboardData || (isStandingsOnly && !policy.preview.isActive)) {
      setAdjustments([]);
      return;
    }
    const isPrivateNonStaff = policy.isPrivateBoard && !hasStaffFirestoreAccess;
    if (isPrivateNonStaff && !userTeamId) {
      setAdjustments([]);
      return;
    }
    const unsub = subscribeAdjustments(
      eventId,
      isPrivateNonStaff ? userTeamId : null,
      (items) => setAdjustments(items),
      () => setAdjustments([])
    );
    return () => unsub();
  }, [
    canSubscribeScoreboardData,
    isStandingsOnly,
    policy.preview.isActive,
    eventId,
    policy.isPrivateBoard,
    hasStaffFirestoreAccess,
    userTeamId,
  ]);

  const totalTilesCount = Object.keys(tiles).length || 1;
  const scoreOnVerifiedOnly = config.scoreOnVerifiedOnly !== false;

  const visibleTeamsRecord = useMemo(
    () => policy.scoreboard.filterVisibleTeams(teams),
    [policy, teams]
  );

  const scoreboard = useMemo(
    () =>
      buildScoreboard({
        teams: visibleTeamsRecord,
        teamProgress,
        tiles,
        rules: {
          scoreOnVerifiedOnly,
          scoringMode,
          useTilePoints,
          rankingConfig: config.rankingConfig,
          boards,
          boardUnlockOnVerifiedOnly: config.boardUnlockOnVerifiedOnly,
          raceFinishConditions: config.raceFinishConditions,
        },
        adjustments,
        filterTeamId: selectedFilterTeam !== 'all' ? selectedFilterTeam : null,
        activityLimit: 40,
      }),
    [
      visibleTeamsRecord,
      teamProgress,
      tiles,
      scoreOnVerifiedOnly,
      scoringMode,
      useTilePoints,
      config.rankingConfig,
      boards,
      config.boardUnlockOnVerifiedOnly,
      config.raceFinishConditions,
      adjustments,
      selectedFilterTeam,
    ]
  );

  const visibleRankedTeams = scoreboard.standings;
  const chartSeries = scoreboard.chartSeries;
  const activityFeed = scoreboard.activityFeed;

  const resolveScorecardInfo = (teamId: string | null) => {
    if (!teamId) return null;
    const full = scoreboard.teamScorecards[teamId];
    const team = teams[teamId];
    const restrictRivalStats =
      isStandingsOnly && !policy.isEffectiveGodView && !policy.submission.isOwnTeam(teamId);

    if (restrictRivalStats && team) {
      return {
        scorecard: buildRosterOnlyTeamScorecard(team),
        isSpoilerRestricted: true,
      };
    }
    if (full) {
      return {
        scorecard: full,
        isSpoilerRestricted: false,
      };
    }
    if (team) {
      return {
        scorecard: buildRosterOnlyTeamScorecard(team),
        isSpoilerRestricted: restrictRivalStats,
      };
    }
    return null;
  };

  const hoveredScorecardInfo = resolveScorecardInfo(hoveredScorecardTeamId);
  const selectedScorecardInfo = resolveScorecardInfo(selectedScorecardTeamId);

  const previewStandingsSummary = useMemo(() => {
    if (
      !isStandingsOnly ||
      !policy.preview.isActive ||
      (standingsSummary && standingsSummary.entries.length > 0) ||
      Object.keys(teams).length === 0
    ) {
      return null;
    }
    const fullSnapshot = buildScoreboard({
      teams,
      teamProgress,
      tiles,
      rules: {
        scoreOnVerifiedOnly,
        scoringMode,
        useTilePoints,
        rankingConfig: config.rankingConfig,
        boards,
        boardUnlockOnVerifiedOnly: config.boardUnlockOnVerifiedOnly,
        raceFinishConditions: config.raceFinishConditions,
      },
      adjustments,
      filterTeamId: null,
      activityLimit: 0,
    });
    const rawSummary = buildStandingsSummary({
      eventId,
      snapshot: fullSnapshot,
      scoringMode,
    });
    if (policy.isPrivateBoard && !policy.isEffectiveGodView) {
      return {
        ...rawSummary,
        entries: redactStandingsSummaryForVisibility(rawSummary.entries, config.visibilityConfig),
      };
    }
    return rawSummary;
  }, [
    isStandingsOnly,
    policy.preview.isActive,
    policy.isPrivateBoard,
    policy.isEffectiveGodView,
    standingsSummary,
    teams,
    teamProgress,
    tiles,
    scoreOnVerifiedOnly,
    scoringMode,
    useTilePoints,
    config.rankingConfig,
    config.visibilityConfig,
    boards,
    config.boardUnlockOnVerifiedOnly,
    config.raceFinishConditions,
    adjustments,
    eventId,
  ]);

  const effectiveStandingsSummary =
    standingsSummary && standingsSummary.entries.length > 0
      ? standingsSummary
      : previewStandingsSummary;
  const isUsingPreviewStandingsFallback = Boolean(
    !(standingsSummary && standingsSummary.entries.length > 0) && previewStandingsSummary
  );

  const selectedSummaryEntry = selectedScorecardTeamId
    ? effectiveStandingsSummary?.entries.find((e) => e.teamId === selectedScorecardTeamId) ?? null
    : null;
  const selectedFullStanding = selectedScorecardTeamId
    ? scoreboard.standings.find((s) => s.team.id === selectedScorecardTeamId) ?? null
    : null;

  const renderTeamTrigger = (
    teamId: string,
    label: string,
    teamObj: typeof teams[string] | undefined,
    iconSize: number,
    heading?: boolean
  ) => (
    <button
      type="button"
      className="team-scorecard-trigger"
      onClick={() => {
        setHoveredScorecardTeamId(null);
        setSelectedScorecardTeamId(teamId);
      }}
      onMouseEnter={(e) => {
        teamPointerRef.current = { x: e.clientX, y: e.clientY };
        setHoveredScorecardTeamId(teamId);
        positionTeamTooltip(e.clientX, e.clientY);
      }}
      onMouseMove={(e) => positionTeamTooltip(e.clientX, e.clientY)}
      onMouseLeave={() => setHoveredScorecardTeamId(null)}
    >
      <TeamIcon team={teamObj} size={iconSize} />
      {heading ? (
        <span className="team-scorecard-trigger-label" style={{ fontSize: '1.2rem', fontWeight: 700 }}>
          {label}
        </span>
      ) : (
        <strong className="team-scorecard-trigger-label">{label}</strong>
      )}
    </button>
  );

  const visibleActiveAdjustments = useMemo(
    () =>
      adjustments.filter(
        (a) =>
          !a.isRevoked &&
          Boolean(visibleTeamsRecord[a.teamId]) &&
          (selectedFilterTeam === 'all' || a.teamId === selectedFilterTeam)
      ),
    [adjustments, visibleTeamsRecord, selectedFilterTeam]
  );

  const chartTeamIds = useMemo(() => {
    if (selectedFilterTeam && selectedFilterTeam !== 'all') {
      return visibleTeamsRecord[selectedFilterTeam] ? [selectedFilterTeam] : [];
    }
    return visibleRankedTeams.map((r) => r.team.id);
  }, [selectedFilterTeam, visibleTeamsRecord, visibleRankedTeams]);

  const modeSubtitle = useMemo(() => {
    if (effectiveRanking.slots.length > 0) {
      const slotParts = effectiveRanking.slots.map((s, idx) => {
        const effMetric =
          s.metric === 'total_points' && !useTilePoints ? 'tile_count' : s.metric;
        const label = s.label?.trim() || getDefaultSlotLabel(effMetric, useTilePoints);
        return `#${idx + 1}: ${label}`;
      });
      const remMetric =
        effectiveRanking.remainingRule.metric === 'total_points' && !useTilePoints
          ? 'tile_count'
          : effectiveRanking.remainingRule.metric;
      const remLabel =
        effectiveRanking.remainingRule.label?.trim() ||
        getDefaultSlotLabel(remMetric, useTilePoints);
      return `${slotParts.join(' • ')} • #${effectiveRanking.slots.length + 1}+: ${remLabel}`;
    }
    if (hasTileProgression) {
      return 'Ranked by Tile Progression ladder, then earliest completion tie-breaker.';
    }
    if (isRaceMode) {
      return 'Board Progression Race — ranked by fastest Race Finish, furthest board, board points, then total points.';
    }
    if (hidePoints) {
      return 'Ranked by total completed tiles, then earliest completion tie-breaker.';
    }
    return 'Standings ranked by total points, then earliest completion tie-breaker.';
  }, [effectiveRanking, hasTileProgression, hidePoints, isRaceMode, useTilePoints]);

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

  const formatMetricHeroBadge = (entry: {
    rankedByMetric?: string | null;
    progressionTierLabel?: string | null;
    finishedAt: number | null;
    furthestBoardId: string | null;
    score: number;
    completedCount: number;
  }): string => {
    const metric = entry.rankedByMetric;
    if (metric === 'tile_progression') {
      return entry.progressionTierLabel || 'Pre-ladder';
    }
    if (metric === 'board_progression') {
      if (entry.finishedAt) return 'FINISHED';
      return formatSafeBoardLabel(entry.furthestBoardId) || 'Stage 1';
    }
    if (metric === 'tile_count' || hideTotalPoints) {
      return `${entry.completedCount} TILES`;
    }
    return `${entry.score} PTS`;
  };

  const renderPointsBreakdownSub = (bonusPts: number, adjPts: number) => {
    if (hideTotalPoints || (bonusPts === 0 && adjPts === 0)) return null;
    const parts: string[] = [];
    if (bonusPts > 0) parts.push(`+${bonusPts} bonus`);
    if (adjPts !== 0) parts.push(`${adjPts > 0 ? '+' : ''}${adjPts} adj`);
    return (
      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>
        {parts.join(' • ')}
      </div>
    );
  };

  // Spoiler-Free Standings-Only View (backed by 1-read `standings/summary`, with live View As fallback)
  if (isStandingsOnly) {
    const summaryHidePoints = hideTotalPoints;
    const summaryRace = isRaceMode;
    const rawEntries = effectiveStandingsSummary?.entries || [];
    const entries =
      vis.standingsScope === 'top_3' ? rawEntries.filter((e) => e.rank <= 3) : rawEntries;
    const showStageCol = summaryRace && vis.showRivalStage;
    const showScoresCol = vis.showRivalScores;
    const ownProgress = userTeamId ? teamProgress[userTeamId] : undefined;
    const ownTeamInEntries = Boolean(userTeamId && entries.some((e) => e.teamId === userTeamId));
    const showOwnTeamExtraCard =
      vis.standingsScope === 'top_3' && Boolean(userTeamId && teams[userTeamId] && ownProgress && !ownTeamInEntries);

    let exclTop2LeaderId: string | null = null;
    if (!hasCustomRanking && showTotalPoints && summaryRace && entries.length > 2) {
      const candidates = entries
        .slice(2)
        .filter((e) => e.score > 0)
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return (a.lastCompletionTime || Infinity) - (b.lastCompletionTime || Infinity);
        });
      exclTop2LeaderId = candidates[0]?.teamId ?? null;
    }

    return (
      <div style={{ padding: '1.5rem', maxWidth: '1450px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.2rem' }}>
              <Trophy size={28} color="var(--accent-primary)" />
              <h1 style={{ fontSize: '1.7rem', margin: 0 }}>Standings</h1>
              <span className="badge badge-unlocked">Spoiler-Free</span>
            </div>
            <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
              {modeSubtitle}
            </p>
          </div>
        </div>

        <div
          style={{
            marginBottom: '1.25rem',
            padding: '0.7rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(56, 189, 248, 0.1)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            color: '#7dd3fc',
            fontSize: '0.86rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Lock size={15} />
          <span>
            Spoiler-Free Standings — individual tile progress, charts, and activity feeds are hidden while boards are private.
            {isUsingPreviewStandingsFallback && (
              <>
                {' '}
                <em>
                  (Preview computed live from current team progress — standings/summary has not synced yet.)
                </em>
              </>
            )}
          </span>
        </div>

        {entries.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
            <Trophy size={32} color="#f59e0b" style={{ marginBottom: '0.75rem' }} />
            <h2 style={{ fontSize: '1.35rem', margin: '0 0 0.5rem 0' }}>Standings Pending</h2>
            <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
              Spoiler-free standings will appear once the first progression sync runs.
            </p>
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
                gap: '1.25rem',
                marginBottom: '1.5rem',
              }}
            >
              {entries.slice(0, 3).map((entry, idx) => {
                const team = teams[entry.teamId];
                const tc = resolveTeamColors(team);
                const titles = ['1st Place', '2nd Place', '3rd Place'];
                const isOwn = Boolean(userTeamId && entry.teamId === userTeamId);
                const ownBoardId = isOwn ? ownProgress?.furthestBoardId ?? null : null;
                const displayBoardId = showStageCol ? entry.furthestBoardId : ownBoardId;
                const stageLabel = formatSafeBoardLabel(displayBoardId);
                const displayScore = showScoresCol
                  ? entry.score
                  : isOwn && ownProgress
                    ? ownProgress.totalScore
                    : null;
                const displayBoardScore = showScoresCol
                  ? entry.furthestBoardScore
                  : isOwn && ownProgress && displayBoardId
                    ? ownProgress.boardScores?.[displayBoardId] ?? 0
                    : null;
                return (
                  <div
                    key={entry.teamId}
                    className="card rune-glow"
                    style={{
                      borderLeft: `6px solid ${tc.primary}`,
                      borderTop: tc.isSolid ? undefined : `2px solid ${tc.secondary}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                        <span>{titles[idx]}</span>
                        {(hasMixedCriteria || hasTileProgression) && entry.rankedByLabel && (
                          <span className="badge badge-unlocked" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>
                            {entry.rankedByLabel}
                          </span>
                        )}
                      </span>
                      <span className="badge badge-unlocked" style={{ fontSize: '0.92rem', padding: '4px 10px' }}>
                        {showScoresCol
                          ? formatMetricHeroBadge(entry)
                          : displayScore !== null
                            ? `${displayScore} PTS`
                            : `#${entry.rank}`}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.35rem' }}>
                      {renderTeamTrigger(entry.teamId, team?.name || entry.teamId, team, 26, true)}
                    </div>
                    {hasTileProgression && showStageCol && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                        {entry.progressionTierLabel ? (
                          <span>
                            Reached <strong>{entry.progressionTierLabel}</strong>
                            {entry.progressionReachedAt
                              ? ` • ${new Date(entry.progressionReachedAt).toLocaleString()}`
                              : ''}
                          </span>
                        ) : (
                          <span>Not on progression ladder yet</span>
                        )}
                      </div>
                    )}
                    {summaryRace && (showStageCol || (isOwn && stageLabel)) && (
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {showScoresCol && entry.finishedAt ? (
                          <span style={{ color: '#34d399', fontWeight: 600 }}>
                            <Flag size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                            Finished {new Date(entry.finishedAt).toLocaleString()}
                          </span>
                        ) : (
                          <span>
                            Stage: <strong>{stageLabel || '—'}</strong>
                            {showBoardPoints && displayBoardScore !== null
                              ? ` (${formatBoardPoints(displayBoardId, displayBoardScore)} pts)`
                              : ''}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {showOwnTeamExtraCard && userTeamId && ownProgress && (
              <div
                className="card"
                style={{
                  marginBottom: '1.25rem',
                  padding: '0.9rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  borderColor: 'var(--accent-primary)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="badge badge-unlocked">Your Team</span>
                  {renderTeamTrigger(userTeamId, teams[userTeamId]?.name || userTeamId, teams[userTeamId], 22)}
                </div>
                <div style={{ display: 'flex', gap: '1rem', fontSize: '0.84rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
                  {summaryRace && ownProgress.furthestBoardId && (
                    <span>
                      Stage: <strong>{formatSafeBoardLabel(ownProgress.furthestBoardId) || '—'}</strong>
                    </span>
                  )}
                  <span>
                    Tiles: <strong>{ownProgress.completedTileCount}</strong>
                  </span>
                  {!summaryHidePoints && (
                    <span>
                      Score: <strong>{ownProgress.totalScore} pts</strong>
                    </span>
                  )}
                </div>
              </div>
            )}

            {showScoresCol && exclTop2LeaderId && (
              <div
                className="card"
                style={{
                  marginBottom: '1.25rem',
                  padding: '0.85rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  borderColor: 'rgba(245, 158, 11, 0.4)',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                  <Flame size={18} color="#f59e0b" />
                  <span>Most Total Points (Excl. 1st &amp; 2nd)</span>
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <TeamIcon team={teams[exclTop2LeaderId]} size={20} />
                  <strong>{teams[exclTop2LeaderId]?.name || exclTop2LeaderId}</strong>
                  <span className="badge badge-unlocked">
                    {entries.find((e) => e.teamId === exclTop2LeaderId)?.score || 0} PTS
                  </span>
                </span>
              </div>
            )}

            <div className="card">
              <div className="table-scroll-region" role="region" aria-label="Spoiler-Free Standings" tabIndex={0}>
                <table className="sortable-table" style={{ minInlineSize: '460px' }}>
                  <thead>
                    <tr>
                      <th scope="col">Rank</th>
                      <th scope="col">Team</th>
                      {hasTileProgression && showStageCol && <th scope="col">Progression</th>}
                      {showStageCol && <th scope="col">Stage / Finish</th>}
                      {showStageCol && isMultiBoard && showBoardPoints && showScoresCol && (
                        <th scope="col">Board Pts</th>
                      )}
                      {showScoresCol && <th scope="col">Tiles</th>}
                      {showScoresCol && !summaryHidePoints && (
                        <th scope="col" style={{ textAlign: 'right' }}>Total Score</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry) => {
                      const team = teams[entry.teamId];
                      const tc = resolveTeamColors(team);
                      const isOwn = Boolean(userTeamId && entry.teamId === userTeamId);
                      const stageLabel = formatSafeBoardLabel(entry.furthestBoardId) || '—';
                      return (
                        <tr key={entry.teamId}>
                          <td
                            style={{
                              fontWeight: 700,
                              position: 'relative',
                              paddingLeft: '14px',
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                position: 'absolute',
                                left: 0,
                                top: '4px',
                                bottom: '4px',
                                width: '4px',
                                borderRadius: '0 3px 3px 0',
                                background: tc.isSolid
                                  ? tc.primary
                                  : `linear-gradient(180deg, ${tc.primary} 0%, ${tc.primary} 50%, ${tc.secondary} 50%, ${tc.secondary} 100%)`,
                              }}
                            />
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                              <span>#{entry.rank}</span>
                              {hasMixedCriteria && entry.rankedByLabel && (
                                <span className="badge badge-unlocked" style={{ fontSize: '0.62rem', padding: '1px 5px' }}>
                                  {entry.rankedByLabel}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              {renderTeamTrigger(entry.teamId, team?.name || entry.teamId, team, 22)}
                              {isOwn && (
                                <span className="badge badge-unlocked" style={{ fontSize: '0.6rem', padding: '1px 5px' }}>
                                  You
                                </span>
                              )}
                            </div>
                          </td>
                          {hasTileProgression && showStageCol && (
                            <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                              {entry.progressionTierLabel ? (
                                <div>
                                  <strong>{entry.progressionTierLabel}</strong>
                                  {entry.progressionReachedAt && (
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                      {new Date(entry.progressionReachedAt).toLocaleString()}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                          )}
                          {showStageCol && (
                            <td style={{ fontSize: '0.82rem', color: showScoresCol && entry.finishedAt ? '#34d399' : 'var(--text-secondary)' }}>
                              {showScoresCol && entry.finishedAt
                                ? `Finished (${new Date(entry.finishedAt).toLocaleString()})`
                                : stageLabel}
                            </td>
                          )}
                          {showStageCol && isMultiBoard && showBoardPoints && showScoresCol && (
                            <td style={{ color: 'var(--text-secondary)' }}>
                              {formatBoardPoints(entry.furthestBoardId, entry.furthestBoardScore)}
                            </td>
                          )}
                          {showScoresCol && (
                            <td style={{ color: 'var(--text-secondary)' }}>{entry.completedCount}</td>
                          )}
                          {showScoresCol && !summaryHidePoints && (
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--accent-primary)' }}>
                              <div>{entry.score}</div>
                              {renderPointsBreakdownSub(entry.bonusTileScore, entry.adjustmentScore)}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        <TeamHoverTooltip
          scorecard={hoveredScorecardInfo?.scorecard ?? null}
          hidePoints={summaryHidePoints}
          isSpoilerRestricted={Boolean(hoveredScorecardInfo?.isSpoilerRestricted)}
          tooltipRef={teamTooltipRef}
          initialPointerRef={teamPointerRef}
          onDismiss={() => setHoveredScorecardTeamId(null)}
        />

        <TeamScorecardModal
          isOpen={Boolean(selectedScorecardInfo)}
          onClose={() => setSelectedScorecardTeamId(null)}
          scorecard={selectedScorecardInfo?.scorecard ?? null}
          rank={selectedSummaryEntry?.rank ?? selectedFullStanding?.rank ?? null}
          teamScore={selectedSummaryEntry?.score ?? selectedFullStanding?.score ?? null}
          teamTilesCompleted={
            selectedSummaryEntry?.completedCount ?? selectedFullStanding?.completedCount ?? null
          }
          hidePoints={summaryHidePoints}
          isSpoilerRestricted={Boolean(selectedScorecardInfo?.isSpoilerRestricted)}
        />
      </div>
    );
  }

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1450px', margin: '0 auto', width: '100%' }}>
      {policy.scoreboard.showSetupModeWarning && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            border: '1px solid #f59e0b',
            color: '#fbbf24',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: 700,
            fontSize: '0.92rem',
          }}
        >
          <AlertTriangle size={18} />
          <span>SETUP MODE IS ON — Scoreboard is hidden from non-God-View users.</span>
        </div>
      )}

      {/* Header + Team Filter */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.2rem' }}>
            <Trophy size={28} color="var(--accent-primary)" />
            <h1 style={{ fontSize: '1.7rem', margin: 0 }}>Championship Scoreboard</h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
            {modeSubtitle}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label htmlFor="overview-team-filter" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Filter View:
          </label>
          <select
            id="overview-team-filter"
            className="input"
            style={{ width: 'auto', minWidth: '190px' }}
            disabled={isTeamLockedToOwn}
            value={selectedFilterTeam}
            onChange={(e) => setSelectedFilterTeam(e.target.value)}
          >
            {!isTeamLockedToOwn && <option value="all">All Teams</option>}
            {Object.values(visibleTeamsRecord).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.id === userTeamId ? ' (Your Team)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {visibleRankedTeams.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
          <Trophy size={32} color="#f59e0b" style={{ marginBottom: '0.75rem' }} />
          <h2 style={{ fontSize: '1.35rem', margin: '0 0 0.5rem 0' }}>No Teams Registered Yet</h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            Teams and scoreboard standings will appear once registered.
          </p>
        </div>
      ) : (
        <>
          {/* Top 3 Podium Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
              gap: '1.25rem',
              marginBottom: '1.5rem',
            }}
          >
            {visibleRankedTeams.slice(0, 3).map((entry, idx) => {
              const tc = resolveTeamColors(entry.team);
              const isOwn = Boolean(userTeamId && entry.team.id === userTeamId);
              const canSeeEntryStage = vis.showRivalStage || isOwn;
              const canSeeEntryScores = vis.showRivalScores || isOwn;
              const icons = [
                <Trophy key="1" size={22} color="#fbbf24" />,
                <Medal key="2" size={22} color="#94a3b8" />,
                <Award key="3" size={22} color="#d97706" />,
              ];
              const titles = ['1st Place', '2nd Place', '3rd Place'];
              const stageLabel = formatSafeBoardLabel(entry.furthestBoardId);
              return (
                <div
                  key={entry.team.id}
                  className="card rune-glow"
                  style={{
                    borderLeft: `6px solid ${tc.primary}`,
                    borderTop: tc.isSolid ? undefined : `2px solid ${tc.secondary}`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                      {icons[idx]}
                      <span>{titles[idx]}</span>
                      {(hasMixedCriteria || hasTileProgression) && (
                        <span className="badge badge-unlocked" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>
                          {entry.rankedByLabel}
                        </span>
                      )}
                    </span>
                    <span className="badge badge-unlocked" style={{ fontSize: '0.92rem', padding: '4px 10px' }}>
                      {canSeeEntryScores ? formatMetricHeroBadge(entry) : `#${entry.rank ?? idx + 1}`}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.35rem' }}>
                    {renderTeamTrigger(entry.team.id, entry.team.name, entry.team, 26, true)}
                  </div>
                  {hasTileProgression && canSeeEntryStage && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                      {entry.progressionTierLabel ? (
                        <span>
                          Reached <strong>{entry.progressionTierLabel}</strong>
                          {entry.progressionReachedTileId ? ` (${entry.progressionReachedTileId})` : ''}
                          {entry.progressionReachedAt
                            ? ` • ${new Date(entry.progressionReachedAt).toLocaleString()}`
                            : ''}
                        </span>
                      ) : (
                        <span>Not on progression ladder yet</span>
                      )}
                    </div>
                  )}
                  {isRaceMode && canSeeEntryStage && (
                    <div style={{ fontSize: '0.82rem', color: canSeeEntryScores && entry.finishedAt ? '#34d399' : 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                      {canSeeEntryScores && entry.finishedAt ? (
                        <strong>
                          <Flag size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                          Finished {new Date(entry.finishedAt).toLocaleString()}
                        </strong>
                      ) : (
                        <span>
                          Stage: <strong>{stageLabel || '—'}</strong>
                          {showBoardPoints && canSeeEntryScores
                            ? ` (${formatBoardPoints(entry.furthestBoardId, entry.furthestBoardScore)} pts)`
                            : ''}
                        </span>
                      )}
                    </div>
                  )}
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                    Captain: {entry.team.captainName || 'None'} • {entry.team.roster.length || entry.team.members.length} Members
                  </div>
                  {canSeeEntryScores && (
                    <>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span>
                          {entry.completedCount} / {totalTilesCount} Tiles
                        </span>
                        <span>{entry.completionPercentage}%</span>
                      </div>
                      <div style={{ height: '7px', borderRadius: '4px', backgroundColor: 'var(--bg-surface-elevated)', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${entry.completionPercentage}%`,
                            height: '100%',
                            background: tc.isSolid
                              ? tc.primary
                              : `repeating-linear-gradient(135deg, ${tc.primary}, ${tc.primary} 10px, ${tc.secondary} 10px, ${tc.secondary} 16px)`,
                          }}
                        />
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Race Mode: Most Total Points (Excl. 1st & 2nd) — legacy events without custom rankingConfig */}
          {!hasCustomRanking && showTotalPoints && isRaceMode && scoreboard.overallPointsLeaderExclTop2TeamId && (
            <div
              className="card"
              style={{
                marginBottom: '1.25rem',
                padding: '0.85rem 1.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                borderColor: 'rgba(245, 158, 11, 0.4)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                <Flame size={18} color="#f59e0b" />
                <span>Most Total Points (Excl. 1st &amp; 2nd)</span>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <TeamIcon team={teams[scoreboard.overallPointsLeaderExclTop2TeamId]} size={20} />
                <strong>
                  {teams[scoreboard.overallPointsLeaderExclTop2TeamId]?.name ||
                    scoreboard.overallPointsLeaderExclTop2TeamId}
                </strong>
                <span className="badge badge-unlocked">
                  {visibleRankedTeams.find(
                    (s) => s.team.id === scoreboard.overallPointsLeaderExclTop2TeamId
                  )?.score || 0}{' '}
                  PTS
                </span>
              </span>
            </div>
          )}

          {/* Points / Tiles Over Time Stepped Chart */}
          {vis.showProgressChart && (
            <ScoreboardProgressChart
              chartSeries={chartSeries}
              chartTeamIds={chartTeamIds}
              teams={teams}
              hidePoints={hideTotalPoints}
              canSeeContributors={policy.scoreboard.canSeeContributorNames}
              showProgressionHint={hasTileProgression || hasBoardProgression}
              resetKey={`${eventId}:${selectedFilterTeam}`}
            />
          )}

          {/* Main Grid: Complete Standings + Activity Feed */}
          <div className="scoreboard-split-wrap">
            <div
              className="scoreboard-split-grid"
              style={vis.showActivityFeed ? undefined : { gridTemplateColumns: '1fr' }}
            >
              {/* Standings Table */}
              <div className="card scoreboard-standings-card">
                <h2 style={{ fontSize: '1.15rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <TrendingUp size={18} color="var(--accent-primary)" />
                  <span>Complete Standings</span>
                </h2>
                <div className="table-scroll-region" role="region" aria-label="Leaderboard Standings" tabIndex={0}>
                  <table className="sortable-table" style={{ minInlineSize: '420px' }}>
                    <thead>
                      <tr>
                        <th scope="col">Rank</th>
                        <th scope="col">Team</th>
                        {hasTileProgression && vis.showRivalStage && <th scope="col">Progression</th>}
                        {isRaceMode && vis.showRivalStage && <th scope="col">Stage / Finish</th>}
                        {isRaceMode && isMultiBoard && showBoardPoints && vis.showRivalStage && vis.showRivalScores && (
                          <th scope="col">Board Pts</th>
                        )}
                        {vis.showRivalScores && <th scope="col">Tiles</th>}
                        {vis.showRivalScores && <th scope="col">Tie-Breaker (Last Scored)</th>}
                        {!hideTotalPoints && vis.showRivalScores && (
                          <th scope="col" style={{ textAlign: 'right' }}>Score</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {(vis.standingsScope === 'top_3'
                        ? visibleRankedTeams.filter(
                            (e, i) => (e.rank ?? i + 1) <= 3 || (userTeamId && e.team.id === userTeamId)
                          )
                        : visibleRankedTeams
                      ).map((entry, idx) => {
                        const tc = resolveTeamColors(entry.team);
                        const isOwn = Boolean(userTeamId && entry.team.id === userTeamId);
                        const canSeeEntryStage = vis.showRivalStage || isOwn;
                        const canSeeEntryScores = vis.showRivalScores || isOwn;
                        const stageLabel = formatSafeBoardLabel(entry.furthestBoardId) || '—';
                        return (
                          <tr key={entry.team.id}>
                            <td
                              style={{
                                fontWeight: 700,
                                position: 'relative',
                                paddingLeft: '14px',
                              }}
                            >
                              <span
                                aria-hidden="true"
                                style={{
                                  position: 'absolute',
                                  left: 0,
                                  top: '4px',
                                  bottom: '4px',
                                  width: '4px',
                                  borderRadius: '0 3px 3px 0',
                                  background: tc.isSolid
                                    ? tc.primary
                                    : `linear-gradient(180deg, ${tc.primary} 0%, ${tc.primary} 50%, ${tc.secondary} 50%, ${tc.secondary} 100%)`,
                                }}
                              />
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                <span>#{entry.rank ?? idx + 1}</span>
                                {hasMixedCriteria && (
                                  <span className="badge badge-unlocked" style={{ fontSize: '0.62rem', padding: '1px 5px' }}>
                                    {entry.rankedByLabel}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td>
                              {renderTeamTrigger(entry.team.id, entry.team.name, entry.team, 22)}
                            </td>
                            {hasTileProgression && vis.showRivalStage && (
                              <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                {canSeeEntryStage && entry.progressionTierLabel ? (
                                  <div>
                                    <strong>{entry.progressionTierLabel}</strong>
                                    {entry.progressionReachedTileId ? ` (${entry.progressionReachedTileId})` : ''}
                                    {entry.progressionReachedAt && (
                                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                        {new Date(entry.progressionReachedAt).toLocaleString()}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  '—'
                                )}
                              </td>
                            )}
                            {isRaceMode && vis.showRivalStage && (
                              <td style={{ fontSize: '0.8rem', color: canSeeEntryScores && entry.finishedAt ? '#34d399' : 'var(--text-secondary)' }}>
                                {canSeeEntryScores && entry.finishedAt
                                  ? `Finished (${new Date(entry.finishedAt).toLocaleString()})`
                                  : canSeeEntryStage
                                    ? stageLabel
                                    : '—'}
                              </td>
                            )}
                            {isRaceMode && isMultiBoard && showBoardPoints && vis.showRivalStage && vis.showRivalScores && (
                              <td style={{ color: 'var(--text-secondary)' }}>
                                {formatBoardPoints(entry.furthestBoardId, entry.furthestBoardScore)}
                              </td>
                            )}
                            {vis.showRivalScores && (
                              <td style={{ color: 'var(--text-secondary)' }}>
                                {entry.completedCount} / {totalTilesCount}
                              </td>
                            )}
                            {vis.showRivalScores && (
                              <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                {entry.lastCompletionTime
                                  ? new Date(entry.lastCompletionTime).toLocaleString()
                                  : '—'}
                              </td>
                            )}
                            {!hideTotalPoints && vis.showRivalScores && (
                              <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--accent-primary)' }}>
                                <div>{entry.score}</div>
                                {renderPointsBreakdownSub(entry.bonusTileScore, entry.adjustmentScore)}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Recent Activity Feed */}
              {vis.showActivityFeed && (
              <div
                className={`card scoreboard-activity-card${activityFeed.length > 0 ? ' scoreboard-activity-card--populated' : ''}`}
              >
                <h2 style={{ fontSize: '1.15rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Clock size={18} color="var(--accent-primary)" />
                  <span>Recent Scored Activity</span>
                </h2>

                <div className="scoreboard-activity-scroll-shell">
                  <div className="scoreboard-activity-list">
                    {activityFeed.length === 0 ? (
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>No scored activity yet.</p>
                    ) : (
                      activityFeed.map((item, i) => (
                        <div
                          key={`${item.teamId}_${item.tileId}_${i}`}
                          className="scoreboard-activity-r4c"
                          style={{
                            borderLeft: `4px solid ${item.teamColor}`,
                            borderRight:
                              item.teamSecondaryColor && item.teamSecondaryColor !== item.teamColor
                                ? `3px solid ${item.teamSecondaryColor}`
                                : undefined,
                          }}
                        >
                          {/* Left: Team bookend (44px) + Team Name + timestamp + clean inline contributors */}
                          <div className="scoreboard-activity-r4c-team">
                            <TeamIcon
                              team={{
                                name: item.teamName,
                                primaryColor: item.teamColor,
                                secondaryColor: item.teamSecondaryColor,
                                iconUrl: item.teamIconUrl,
                                iconCrop: item.teamIconCrop,
                              }}
                              size={44}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <strong style={{ color: 'var(--text-primary)', fontSize: '0.86rem' }}>
                                  {item.teamName}
                                </strong>
                                {item.timestamp > 0 && (
                                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                    • {new Date(item.timestamp).toLocaleString()}
                                  </span>
                                )}
                              </div>
                              {policy.scoreboard.canSeeContributorNames && item.playerDetails.length > 0 && (
                                <div className="scoreboard-activity-inline-contrib">
                                  {item.playerDetails.map((p, pIdx) => (
                                    <React.Fragment key={`${p.name}_${pIdx}`}>
                                      {pIdx > 0 && (
                                        <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                                          •
                                        </span>
                                      )}
                                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                        {p.avatarUrl ? (
                                          <img
                                            src={p.avatarUrl}
                                            alt=""
                                            style={{ width: '14px', height: '14px', borderRadius: '50%', flexShrink: 0 }}
                                          />
                                        ) : (
                                          <span
                                            aria-hidden="true"
                                            className="scoreboard-activity-avatar-fallback"
                                            style={{ backgroundColor: item.teamColor }}
                                          >
                                            {(p.name || '?').trim().charAt(0).toUpperCase()}
                                          </span>
                                        )}
                                        <span>{p.name}</span>
                                      </span>
                                    </React.Fragment>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Right: Stacked tile metadata + optional 44px Tile Identity Emblem */}
                          <div className="scoreboard-activity-r4c-tile">
                            <div style={{ textAlign: 'right', minWidth: 0 }}>
                              <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{item.tileName}</div>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'flex-end',
                                  gap: '5px',
                                  flexWrap: 'wrap',
                                  marginTop: '2px',
                                }}
                              >
                                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                  {item.tileId}
                                </span>
                                {!hidePoints && item.tilePoints > 0 && (
                                  <span className="badge badge-unlocked" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>
                                    {item.tilePoints} pts
                                  </span>
                                )}
                                <span className={`badge badge-${item.status.replace('_', '-')}`} style={{ fontSize: '0.66rem', padding: '1px 6px' }}>
                                  {item.status}
                                </span>
                              </div>
                            </div>
                            <TileIdentityEmblem stamp={item.tileIconStamp} size={44} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
              )}
            </div>
          </div>

          {/* Active Manual Score Adjustments (progressive disclosure: only when present) */}
          {!hidePoints && visibleActiveAdjustments.length > 0 && (
            <div className="card" style={{ marginTop: '1.5rem' }}>
              <h2 style={{ fontSize: '1.15rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Scale size={18} color="var(--accent-primary)" />
                <span>Score Adjustments</span>
              </h2>
              <div className="table-scroll-region" role="region" aria-label="Active Score Adjustments">
                <table className="sortable-table" style={{ minInlineSize: '420px' }}>
                  <thead>
                    <tr>
                      <th scope="col">Team</th>
                      <th scope="col">Delta</th>
                      <th scope="col">Scope</th>
                      <th scope="col">Reason</th>
                      <th scope="col">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleActiveAdjustments.map((adj) => {
                      const team = teams[adj.teamId];
                      return (
                        <tr key={adj.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <TeamIcon team={team} size={18} />
                              <strong>{team?.name || adj.teamId}</strong>
                            </div>
                          </td>
                          <td style={{ fontWeight: 700, color: adj.delta > 0 ? '#34d399' : '#f87171' }}>
                            {adj.delta > 0 ? `+${adj.delta}` : adj.delta} pts
                          </td>
                          <td style={{ color: 'var(--text-secondary)' }}>
                            {adj.scope === 'board' && adj.boardId
                              ? formatSafeBoardLabel(adj.boardId) || adj.boardId
                              : 'Overall'}
                          </td>
                          <td>{adj.reason}</td>
                          <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            {new Date(adj.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <TeamHoverTooltip
            scorecard={hoveredScorecardInfo?.scorecard ?? null}
            hidePoints={hideTotalPoints}
            isSpoilerRestricted={Boolean(hoveredScorecardInfo?.isSpoilerRestricted)}
            tooltipRef={teamTooltipRef}
            initialPointerRef={teamPointerRef}
            onDismiss={() => setHoveredScorecardTeamId(null)}
          />

          <TeamScorecardModal
            isOpen={Boolean(selectedScorecardInfo)}
            onClose={() => setSelectedScorecardTeamId(null)}
            scorecard={selectedScorecardInfo?.scorecard ?? null}
            rank={selectedFullStanding?.rank ?? null}
            teamScore={selectedFullStanding?.score ?? null}
            teamTilesCompleted={selectedFullStanding?.completedCount ?? null}
            hidePoints={hideTotalPoints}
            isSpoilerRestricted={Boolean(selectedScorecardInfo?.isSpoilerRestricted)}
          />
        </>
      )}
    </div>
  );
};
