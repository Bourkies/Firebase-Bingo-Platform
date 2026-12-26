import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import {
  Trophy,
  Medal,
  Award,
  TrendingUp,
  Clock,
  ExternalLink,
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
  resolveEffectiveRankingConfig,
  resolveEventBoards,
  resolveUseTilePoints,
} from '../../domain/conditions';
import { buildRosterOnlyTeamScorecard, buildScoreboard } from '../../domain/scoring';
import { resolveTeamColors } from '../../domain/teamColors';
import { subscribeAdjustments } from '../../services/firestore/adjustments';
import { firestoreEventSessionGateway } from '../../services/firestore/eventSession';
import { TeamColorSwatch, TeamIcon } from '../../components/ui/TeamSwatch';
import { TeamHoverTooltip } from '../../components/scoreboard/TeamHoverTooltip';
import { TeamScorecardModal } from '../../components/scoreboard/TeamScorecardModal';
import { computeTooltipCoords } from '../../components/board/BoardTileTooltip';
import type { ScoreAdjustment, ScoringMode, StandingsSummaryDoc } from '../../types';

export interface ScoreboardChartTick {
  ts: number;
  frac: number;
  anchor: 'start' | 'middle' | 'end';
  label: string;
}

/**
 * Computes responsive SVG viewBox dimensions for the Points Over Time chart so it
 * stretches across wide desktop cards while keeping a readable floor on narrow screens.
 */
export function computeScoreboardChartDimensions(containerWidth: number): {
  width: number;
  height: number;
} {
  const safeWidth =
    Number.isFinite(containerWidth) && containerWidth > 0 ? Math.floor(containerWidth) : 1100;
  const width = Math.max(560, safeWidth);
  const height = Math.max(260, Math.min(400, Math.round(width * 0.29)));
  return { width, height };
}

/**
 * Builds evenly spaced X-axis time ticks scaled to chart width, omitting intermediate ticks
 * whose formatted label duplicates the previous kept tick or the end tick.
 */
export function buildChartTimeTicks(
  minTs: number,
  maxTs: number,
  chartWidth: number
): ScoreboardChartTick[] {
  const showTime = maxTs - minTs < 48 * 3600 * 1000;
  const formatLabel = (ts: number) =>
    showTime
      ? new Date(ts).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : new Date(ts).toLocaleDateString();

  if (maxTs <= minTs) {
    return [{ ts: minTs, frac: 0, anchor: 'start', label: formatLabel(minTs) }];
  }

  const fractions =
    chartWidth >= 960
      ? [0, 0.25, 0.5, 0.75, 1]
      : chartWidth >= 680
        ? [0, 0.5, 1]
        : [0, 1];

  const span = maxTs - minTs;
  const endLabel = formatLabel(maxTs);
  const ticks: ScoreboardChartTick[] = [];

  for (let i = 0; i < fractions.length; i += 1) {
    const frac = fractions[i];
    const ts = minTs + span * frac;
    const isStart = i === 0;
    const isEnd = i === fractions.length - 1;
    const label = isEnd ? endLabel : formatLabel(ts);

    if (!isStart && !isEnd) {
      const prevLabel = ticks[ticks.length - 1]?.label;
      if (label === prevLabel || label === endLabel) continue;
    }

    ticks.push({
      ts,
      frac,
      anchor: isStart ? 'start' : isEnd ? 'end' : 'middle',
      label,
    });
  }

  return ticks;
}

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
  const boardTitleById = useMemo(
    () => new Map(boards.map((b) => [b.id, b.title || b.id])),
    [boards]
  );

  const [selectedFilterTeam, setSelectedFilterTeam] = useState<string>('all');
  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);
  const [standingsSummary, setStandingsSummary] = useState<StandingsSummaryDoc | null>(null);
  const [adjustments, setAdjustments] = useState<ScoreAdjustment[]>([]);
  const [chartContainerEl, setChartContainerEl] = useState<HTMLDivElement | null>(null);
  const [chartContainerWidth, setChartContainerWidth] = useState<number>(1100);

  useEffect(() => {
    if (!chartContainerEl) return;
    const measure = () => {
      const nextWidth = Math.floor(chartContainerEl.getBoundingClientRect().width);
      if (nextWidth > 0) {
        setChartContainerWidth(nextWidth);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(chartContainerEl);
    return () => observer.disconnect();
  }, [chartContainerEl]);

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

  // Subscribe to active score adjustments when not in Standings Only mode
  useEffect(() => {
    if (!canSubscribeScoreboardData || isStandingsOnly) {
      setAdjustments([]);
      return;
    }
    const isPrivateNonStaff = policy.isPrivateBoard && !policy.isEventMod;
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
    eventId,
    policy.isPrivateBoard,
    policy.isEventMod,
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

  const selectedSummaryEntry = selectedScorecardTeamId
    ? standingsSummary?.entries.find((e) => e.teamId === selectedScorecardTeamId) ?? null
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
      return entry.furthestBoardId
        ? boardTitleById.get(entry.furthestBoardId) || entry.furthestBoardId
        : 'Stage 1';
    }
    if (metric === 'tile_count' || hidePoints) {
      return `${entry.completedCount} TILES`;
    }
    return `${entry.score} PTS`;
  };

  const renderPointsBreakdownSub = (bonusPts: number, adjPts: number) => {
    if (hidePoints || (bonusPts === 0 && adjPts === 0)) return null;
    const parts: string[] = [];
    if (bonusPts > 0) parts.push(`+${bonusPts} bonus`);
    if (adjPts !== 0) parts.push(`${adjPts > 0 ? '+' : ''}${adjPts} adj`);
    return (
      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>
        {parts.join(' • ')}
      </div>
    );
  };

  // Spoiler-Free Standings-Only View (backed by 1-read `standings/summary`)
  if (isStandingsOnly) {
    const entries = standingsSummary?.entries || [];
    const summaryHidePoints = hidePoints;
    const summaryRace = isRaceMode;

    let exclTop2LeaderId: string | null = null;
    if (!hasCustomRanking && summaryRace && entries.length > 2) {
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
                const stageLabel = entry.furthestBoardId
                  ? boardTitleById.get(entry.furthestBoardId) || entry.furthestBoardId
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
                        {formatMetricHeroBadge(entry)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.35rem' }}>
                      {renderTeamTrigger(entry.teamId, team?.name || entry.teamId, team, 26, true)}
                    </div>
                    {hasTileProgression && (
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
                    {summaryRace && (
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {entry.finishedAt ? (
                          <span style={{ color: '#34d399', fontWeight: 600 }}>
                            <Flag size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                            Finished {new Date(entry.finishedAt).toLocaleString()}
                          </span>
                        ) : (
                          <span>
                            Stage: <strong>{stageLabel || '—'}</strong>
                            {!summaryHidePoints && isMultiBoard ? ` (${entry.furthestBoardScore} pts)` : ''}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {exclTop2LeaderId && (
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
                      {hasTileProgression && <th scope="col">Progression</th>}
                      {summaryRace && <th scope="col">Stage / Finish</th>}
                      {summaryRace && isMultiBoard && !summaryHidePoints && <th scope="col">Board Pts</th>}
                      <th scope="col">Tiles</th>
                      {!summaryHidePoints && <th scope="col" style={{ textAlign: 'right' }}>Total Score</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((entry) => {
                      const team = teams[entry.teamId];
                      const stageLabel = entry.furthestBoardId
                        ? boardTitleById.get(entry.furthestBoardId) || entry.furthestBoardId
                        : '—';
                      return (
                        <tr key={entry.teamId}>
                          <td style={{ fontWeight: 700 }}>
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
                            {renderTeamTrigger(entry.teamId, team?.name || entry.teamId, team, 22)}
                          </td>
                          {hasTileProgression && (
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
                          {summaryRace && (
                            <td style={{ fontSize: '0.82rem', color: entry.finishedAt ? '#34d399' : 'var(--text-secondary)' }}>
                              {entry.finishedAt
                                ? `Finished (${new Date(entry.finishedAt).toLocaleString()})`
                                : stageLabel}
                            </td>
                          )}
                          {summaryRace && isMultiBoard && !summaryHidePoints && (
                            <td style={{ color: 'var(--text-secondary)' }}>{entry.furthestBoardScore}</td>
                          )}
                          <td style={{ color: 'var(--text-secondary)' }}>{entry.completedCount}</td>
                          {!summaryHidePoints && (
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

  // Stepped SVG Chart Bounds (scales responsively to container width)
  const { width: chartW, height: chartH } = computeScoreboardChartDimensions(chartContainerWidth);
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const minTs = chartSeries[0]?.timestamp ?? 0;
  const maxTs = chartSeries[chartSeries.length - 1]?.timestamp ?? minTs + 86400000;
  const spanTs = Math.max(1, maxTs - minTs);
  const maxScore = Math.max(
    1,
    ...chartSeries.flatMap((pt) => chartTeamIds.map((tid) => pt.scores[tid] || 0))
  );
  const timeTicks = buildChartTimeTicks(minTs, maxTs, chartW);
  const pointRadius = chartSeries.length > 100 ? 3.2 : 4.2;

  const toX = (ts: number) => padL + ((ts - minTs) / spanTs) * plotW;
  const toY = (val: number) => padT + plotH - (val / maxScore) * plotH;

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
              const icons = [
                <Trophy key="1" size={22} color="#fbbf24" />,
                <Medal key="2" size={22} color="#94a3b8" />,
                <Award key="3" size={22} color="#d97706" />,
              ];
              const titles = ['1st Place', '2nd Place', '3rd Place'];
              const stageLabel = entry.furthestBoardId
                ? boardTitleById.get(entry.furthestBoardId) || entry.furthestBoardId
                : null;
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
                      {formatMetricHeroBadge(entry)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.35rem' }}>
                    {renderTeamTrigger(entry.team.id, entry.team.name, entry.team, 26, true)}
                  </div>
                  {hasTileProgression && (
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
                  {isRaceMode && (
                    <div style={{ fontSize: '0.82rem', color: entry.finishedAt ? '#34d399' : 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                      {entry.finishedAt ? (
                        <strong>
                          <Flag size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                          Finished {new Date(entry.finishedAt).toLocaleString()}
                        </strong>
                      ) : (
                        <span>
                          Stage: <strong>{stageLabel || '—'}</strong>
                          {!hidePoints && isMultiBoard ? ` (${entry.furthestBoardScore} pts)` : ''}
                        </span>
                      )}
                    </div>
                  )}
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                    Captain: {entry.team.captainName || 'None'} • {entry.team.roster.length || entry.team.members.length} Members
                  </div>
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
                </div>
              );
            })}
          </div>

          {/* Race Mode: Most Total Points (Excl. 1st & 2nd) — legacy events without custom rankingConfig */}
          {!hasCustomRanking && isRaceMode && scoreboard.overallPointsLeaderExclTop2TeamId && (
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
          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <TrendingUp size={18} color="var(--accent-primary)" />
                  <span>{hidePoints ? 'Tiles Over Time' : 'Points Over Time'}</span>
                </h2>
                {(hasTileProgression || hasBoardProgression) && (
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Chart tracks cumulative {hidePoints ? 'tiles' : 'points'}; podium ranks follow configured progression slots.
                  </div>
                )}
              </div>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  {chartTeamIds.map((tid) => {
                    const tc = resolveTeamColors(teams[tid]);
                    return (
                      <span key={tid} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem' }}>
                        <TeamColorSwatch primary={tc.primary} secondary={tc.secondary} size={11} />
                        <span>{teams[tid]?.name || tid}</span>
                      </span>
                    );
                  })}
                </div>
              </div>

              {chartSeries.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  No scored completions recorded yet for the chart.
                </div>
              ) : (
                <div ref={setChartContainerEl} style={{ width: '100%', overflowX: 'auto' }}>
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    style={{ width: '100%', minWidth: '560px', height: `${chartH}px`, display: 'block' }}
                  >
                    {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                      const y = padT + plotH * (1 - frac);
                      const val = Math.round(maxScore * frac);
                      return (
                        <g key={frac}>
                          <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="var(--border-subtle)" strokeDasharray="3 3" />
                          <text x={padL - 8} y={y} textAnchor="end" dominantBaseline="central" fill="var(--text-muted)" fontSize={11}>
                            {val}
                          </text>
                        </g>
                      );
                    })}

                    {timeTicks.map((tick) => {
                      const x = padL + tick.frac * plotW;
                      const isIntermediate = tick.anchor === 'middle';
                      return (
                        <g key={`${tick.frac}_${tick.label}`}>
                          {isIntermediate && (
                            <line
                              x1={x}
                              y1={padT}
                              x2={x}
                              y2={padT + plotH}
                              stroke="var(--border-subtle)"
                              strokeDasharray="3 4"
                              opacity={0.55}
                            />
                          )}
                          <text
                            x={x}
                            y={chartH - 10}
                            textAnchor={tick.anchor}
                            fill="var(--text-muted)"
                            fontSize={11}
                          >
                            {tick.label}
                          </text>
                        </g>
                      );
                    })}

                    {chartTeamIds.map((tid) => {
                      const tc = resolveTeamColors(teams[tid]);
                      const pts = chartSeries;
                      if (pts.length === 0) return null;

                      let d = `M ${toX(pts[0].timestamp)} ${toY(0)}`;
                      pts.forEach((p, i) => {
                        const x = toX(p.timestamp);
                        const prevScore = i > 0 ? pts[i - 1].scores[tid] || 0 : 0;
                        const currScore = p.scores[tid] || 0;
                        d += ` L ${x} ${toY(prevScore)} L ${x} ${toY(currScore)}`;
                      });

                      return (
                        <g key={tid}>
                          <path d={d} fill="none" stroke={tc.primary} strokeWidth={tc.isSolid ? 2.6 : 2.8} />
                          {!tc.isSolid && (
                            <path
                              d={d}
                              fill="none"
                              stroke={tc.secondary}
                              strokeWidth={2.8}
                              strokeDasharray="10 10"
                            />
                          )}
                          {pts.map((p, idx) =>
                            p.activeTeamId === tid ? (
                              <circle
                                key={idx}
                                cx={toX(p.timestamp)}
                                cy={toY(p.scores[tid] || 0)}
                                r={hoveredPointIdx === idx ? 6 : pointRadius}
                                fill={tc.primary}
                                stroke={tc.isSolid ? '#0f172a' : tc.secondary}
                                strokeWidth={tc.isSolid ? 1.5 : 2}
                                style={{ cursor: 'pointer' }}
                                onMouseEnter={() => setHoveredPointIdx(idx)}
                                onMouseLeave={() => setHoveredPointIdx(null)}
                              />
                            ) : null
                          )}
                        </g>
                      );
                    })}
                  </svg>

                  {hoveredPointIdx !== null && chartSeries[hoveredPointIdx] && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textAlign: 'center', marginTop: '4px' }}>
                      <strong>{teams[chartSeries[hoveredPointIdx].activeTeamId]?.name}</strong> reached{' '}
                      <strong>
                        {chartSeries[hoveredPointIdx].scores[chartSeries[hoveredPointIdx].activeTeamId]}{' '}
                        {hidePoints ? 'tiles' : 'pts'}
                      </strong>{' '}
                      on {new Date(chartSeries[hoveredPointIdx].timestamp).toLocaleString()}
                    </div>
                  )}
                </div>
              )}
            </div>

          {/* Main Grid: Complete Standings + Activity Feed */}
          <div className="scoreboard-split-wrap">
            <div className="scoreboard-split-grid">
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
                        {hasTileProgression && <th scope="col">Progression</th>}
                        {isRaceMode && <th scope="col">Stage / Finish</th>}
                        {isRaceMode && isMultiBoard && !hidePoints && <th scope="col">Board Pts</th>}
                        <th scope="col">Tiles</th>
                        <th scope="col">Tie-Breaker (Last Scored)</th>
                        {!hidePoints && <th scope="col" style={{ textAlign: 'right' }}>Score</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRankedTeams.map((entry, idx) => {
                        const stageLabel = entry.furthestBoardId
                          ? boardTitleById.get(entry.furthestBoardId) || entry.furthestBoardId
                          : '—';
                        return (
                          <tr key={entry.team.id}>
                            <td style={{ fontWeight: 700 }}>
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
                            {hasTileProgression && (
                              <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                {entry.progressionTierLabel ? (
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
                            {isRaceMode && (
                              <td style={{ fontSize: '0.8rem', color: entry.finishedAt ? '#34d399' : 'var(--text-secondary)' }}>
                                {entry.finishedAt
                                  ? `Finished (${new Date(entry.finishedAt).toLocaleString()})`
                                  : stageLabel}
                              </td>
                            )}
                            {isRaceMode && isMultiBoard && !hidePoints && (
                              <td style={{ color: 'var(--text-secondary)' }}>{entry.furthestBoardScore}</td>
                            )}
                            <td style={{ color: 'var(--text-secondary)' }}>
                              {entry.completedCount} / {totalTilesCount}
                            </td>
                            <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              {entry.lastCompletionTime
                                ? new Date(entry.lastCompletionTime).toLocaleString()
                                : '—'}
                            </td>
                            {!hidePoints && (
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
                          style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            backgroundColor: 'var(--bg-surface-elevated)',
                            borderLeft: `4px solid ${item.teamColor}`,
                            borderRight:
                              item.teamSecondaryColor && item.teamSecondaryColor !== item.teamColor
                                ? `3px solid ${item.teamSecondaryColor}`
                                : undefined,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '10px',
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <TeamIcon
                                team={{
                                  name: item.teamName,
                                  primaryColor: item.teamColor,
                                  secondaryColor: item.teamSecondaryColor,
                                  iconUrl: item.teamIconUrl,
                                }}
                                size={18}
                              />
                              <strong style={{ color: item.teamColor, fontSize: '0.85rem' }}>{item.teamName}</strong>
                              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>{item.tileId}</span>
                              <span className={`badge badge-${item.status.replace('_', '-')}`} style={{ fontSize: '0.68rem' }}>
                                {item.status}
                              </span>
                            </div>
                            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{item.tileName}</div>
                            {policy.scoreboard.canSeeContributorNames && item.players.length > 0 && (
                              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                                {item.players.join(', ')}
                              </div>
                            )}
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              {item.timestamp ? new Date(item.timestamp).toLocaleString() : ''}
                            </div>
                          </div>

                          {item.evidenceUrl && (
                            <a
                              href={item.evidenceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-secondary btn-icon"
                              title="Open Evidence"
                            >
                              <ExternalLink size={14} />
                            </a>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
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
                              ? boardTitleById.get(adj.boardId) || adj.boardId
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
            hidePoints={hidePoints}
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
            hidePoints={hidePoints}
            isSpoilerRestricted={Boolean(selectedScorecardInfo?.isSpoilerRestricted)}
          />
        </>
      )}
    </div>
  );
};
