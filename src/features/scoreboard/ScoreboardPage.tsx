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
import { useEventSubscriptionScope } from '../../hooks/useEventSubscriptionScope';
import { resolveEventBoards } from '../../domain/conditions';
import {
  projectScoreboardView,
  resolveViewerUnlockedBoardIds,
} from '../../domain/visibilityProjection';
import { resolveTeamColors } from '../../domain/teamColors';
import { getTeamCaptainNames } from '../../domain/roster';
import { firestoreEventSessionGateway } from '../../services/firestore/eventSession';
import { TeamIcon } from '../../components/ui/TeamSwatch';
import { TeamHoverTooltip } from '../../components/scoreboard/TeamHoverTooltip';
import { TeamScorecardModal } from '../../components/scoreboard/TeamScorecardModal';
import { TileIdentityEmblem } from '../../components/board/TileIdentityEmblem';
import { ScoreboardProgressChart } from '../../components/scoreboard/ScoreboardProgressChart';
import { computeTooltipCoords } from '../../components/ui/FloatingPopoverTooltip';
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
  const vis = policy.scoreboard.visibilityConfig;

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
    isMultiBoard &&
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
      viewerUnlockedBoardIds,
      selectedFilterTeam,
    ]
  );

  const hoveredScorecardInfo = projection.resolveTeamScorecard(hoveredScorecardTeamId);
  const selectedScorecardInfo = projection.resolveTeamScorecard(selectedScorecardTeamId);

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

  const renderPointsBreakdownSub = (bonusPts: number, adjPts: number) => {
    if (projection.hideTotalPoints || (bonusPts === 0 && adjPts === 0)) return null;
    const parts: string[] = [];
    if (bonusPts > 0) parts.push(`+${bonusPts} bonus`);
    if (adjPts !== 0) parts.push(`${adjPts > 0 ? '+' : ''}${adjPts} adj`);
    return (
      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>
        {parts.join(' • ')}
      </div>
    );
  };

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

  const isFullMode = projection.mode === 'full';
  const showFullEmptyState = projection.allRows.length === 0;
  const podiumIcons = [
    <Trophy key="1" size={22} color="#fbbf24" />,
    <Medal key="2" size={22} color="#94a3b8" />,
    <Award key="3" size={22} color="#d97706" />,
  ];
  const podiumTitles = ['1st Place', '2nd Place', '3rd Place'];

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1450px', margin: '0 auto', width: '100%' }}>
      {isFullMode && policy.scoreboard.showSetupModeWarning && (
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

      {/* Unified Header */}
      <div
        className={isFullMode ? undefined : 'card'}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: isFullMode ? '1.5rem' : '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.2rem' }}>
            <Trophy size={28} color="var(--accent-primary)" />
            <h1 style={{ fontSize: '1.7rem', margin: 0 }}>
              {isFullMode ? 'Championship Scoreboard' : 'Standings'}
            </h1>
            {!isFullMode && <span className="badge badge-unlocked">Spoiler-Free</span>}
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
            {projection.modeSubtitle}
          </p>
        </div>

        {isFullMode && (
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
              {Object.values(projection.visibleTeamsRecord).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.id === userTeamId ? ' (Your Team)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!isFullMode && (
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
            {projection.isUsingPreviewStandingsFallback && (
              <>
                {' '}
                <em>
                  (Preview computed live from current team progress — standings/summary has not synced yet.)
                </em>
              </>
            )}
          </span>
        </div>
      )}

      {showFullEmptyState ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
          <Trophy size={32} color="#f59e0b" style={{ marginBottom: '0.75rem' }} />
          <h2 style={{ fontSize: '1.35rem', margin: '0 0 0.5rem 0' }}>
            {isFullMode ? 'No Teams Registered Yet' : 'Standings Pending'}
          </h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            {isFullMode
              ? 'Teams and scoreboard standings will appear once registered.'
              : 'Spoiler-free standings will appear once the first progression sync runs.'}
          </p>
        </div>
      ) : (
        <>
          {/* Unified Top 3 Podium Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
              gap: '1.25rem',
              marginBottom: '1.5rem',
            }}
          >
            {projection.podiumRows.map((row, idx) => {
              const tc = resolveTeamColors(row.team);
              return (
                <div
                  key={row.teamId}
                  className="card rune-glow"
                  style={{
                    borderLeft: `6px solid ${tc.primary}`,
                    borderTop: tc.isSolid ? undefined : `2px solid ${tc.secondary}`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                      {isFullMode && podiumIcons[idx]}
                      <span>{podiumTitles[idx] || `#${row.rank}`}</span>
                      {(projection.hasMixedCriteria || projection.hasTileProgression) && row.rankedByLabel && (
                        <span className="badge badge-unlocked" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>
                          {row.rankedByLabel}
                        </span>
                      )}
                    </span>
                    <span className="badge badge-unlocked" style={{ fontSize: '0.92rem', padding: '4px 10px' }}>
                      {row.heroBadge}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.35rem' }}>
                    {renderTeamTrigger(row.teamId, row.teamName, row.team, 26, true)}
                  </div>
                  {projection.hasTileProgression && row.canSeeStage && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                      {row.progressionTierLabel ? (
                        <span>
                          Reached <strong>{row.progressionTierLabel}</strong>
                          {row.progressionReachedTileId ? ` (${row.progressionReachedTileId})` : ''}
                          {row.progressionReachedAt
                            ? ` • ${new Date(row.progressionReachedAt).toLocaleString()}`
                            : ''}
                        </span>
                      ) : (
                        <span>Not on progression ladder yet</span>
                      )}
                    </div>
                  )}
                  {projection.isRaceMode && row.canSeeStage && (
                    <div style={{ fontSize: '0.82rem', color: row.finishedAt ? '#34d399' : 'var(--text-secondary)', marginBottom: isFullMode ? '0.35rem' : undefined }}>
                      {row.finishedAt ? (
                        <strong>
                          <Flag size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                          Finished {new Date(row.finishedAt).toLocaleString()}
                        </strong>
                      ) : (
                        <span>
                          Stage: <strong>{row.stageLabel || '—'}</strong>
                          {projection.showBoardPoints && row.formattedBoardPoints !== null
                            ? ` (${row.formattedBoardPoints} pts)`
                            : ''}
                        </span>
                      )}
                    </div>
                  )}
                  {isFullMode && row.team && (() => {
                    const captainNames = getTeamCaptainNames(row.team);
                    return (
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                        {captainNames.length > 1 ? 'Captains' : 'Captain'}: {captainNames.length > 0 ? captainNames.join(', ') : 'None'} • {row.team.roster.length || row.team.members.length} Members
                      </div>
                    );
                  })()}
                  {isFullMode && row.canSeeScores && row.completedCount !== null && row.completionPercentage !== null && (
                    <>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span>
                          {row.completedCount} / {projection.totalTilesCount} Tiles
                        </span>
                        <span>{row.completionPercentage}%</span>
                      </div>
                      <div style={{ height: '7px', borderRadius: '4px', backgroundColor: 'var(--bg-surface-elevated)', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${row.completionPercentage}%`,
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

          {/* Own Team Extra Card (Top 3 scope in Standings-Only when own team is ranked 4th+) */}
          {projection.ownTeamExtraCard && (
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
                {renderTeamTrigger(
                  projection.ownTeamExtraCard.teamId,
                  projection.ownTeamExtraCard.team.name,
                  projection.ownTeamExtraCard.team,
                  22
                )}
              </div>
              <div style={{ display: 'flex', gap: '1rem', fontSize: '0.84rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
                {projection.isRaceMode && projection.ownTeamExtraCard.stageLabel && (
                  <span>
                    Stage: <strong>{projection.ownTeamExtraCard.stageLabel}</strong>
                  </span>
                )}
                <span>
                  Tiles: <strong>{projection.ownTeamExtraCard.completedCount}</strong>
                </span>
                {!projection.hideTotalPoints && (
                  <span>
                    Score: <strong>{projection.ownTeamExtraCard.score} pts</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Legacy Race Mode: Most Total Points (Excl. 1st & 2nd) */}
          {projection.exclTop2Leader && (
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
                <TeamIcon team={projection.exclTop2Leader.team} size={20} />
                <strong>
                  {projection.exclTop2Leader.team?.name || projection.exclTop2Leader.teamId}
                </strong>
                <span className="badge badge-unlocked">{projection.exclTop2Leader.score} PTS</span>
              </span>
            </div>
          )}

          {/* Points / Tiles Over Time Stepped Chart */}
          {isFullMode && vis.showProgressChart && (
            <ScoreboardProgressChart
              chartSeries={projection.chartSeries}
              chartTeamIds={projection.chartTeamIds}
              teams={teams}
              hidePoints={projection.hideTotalPoints}
              canSeeContributors={policy.scoreboard.canSeeContributorNames}
              showProgressionHint={projection.hasTileProgression || projection.isRaceMode}
              resetKey={`${eventId}:${selectedFilterTeam}`}
            />
          )}

          {/* Unified Standings Table (+ Activity Feed in Full Mode) */}
          <div className={isFullMode ? 'scoreboard-split-wrap' : undefined}>
            <div
              className={isFullMode ? 'scoreboard-split-grid' : undefined}
              style={isFullMode && !vis.showActivityFeed ? { gridTemplateColumns: '1fr' } : undefined}
            >
              <div className={isFullMode ? 'card scoreboard-standings-card' : 'card'}>
                {isFullMode && (
                  <h2 style={{ fontSize: '1.15rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <TrendingUp size={18} color="var(--accent-primary)" />
                    <span>Complete Standings</span>
                  </h2>
                )}
                <div
                  className="table-scroll-region"
                  role="region"
                  aria-label={isFullMode ? 'Leaderboard Standings' : 'Spoiler-Free Standings'}
                  tabIndex={0}
                >
                  <table className="sortable-table" style={{ minInlineSize: isFullMode ? '420px' : '460px' }}>
                    <thead>
                      <tr>
                        <th scope="col">Rank</th>
                        <th scope="col">Team</th>
                        {projection.columns.showProgression && <th scope="col">Progression</th>}
                        {projection.columns.showStage && <th scope="col">Stage / Finish</th>}
                        {projection.columns.showBoardPoints && <th scope="col">Board Pts</th>}
                        {projection.columns.showTiles && <th scope="col">Tiles</th>}
                        {projection.columns.showTieBreaker && (
                          <th scope="col">Tie-Breaker (Last Scored)</th>
                        )}
                        {projection.columns.showScore && (
                          <th scope="col" style={{ textAlign: 'right' }}>
                            {isFullMode ? 'Score' : 'Total Score'}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {projection.tableRows.map((row) => {
                        const tc = resolveTeamColors(row.team);
                        return (
                          <tr key={row.teamId}>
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
                                <span>#{row.rank}</span>
                                {projection.hasMixedCriteria && row.rankedByLabel && (
                                  <span className="badge badge-unlocked" style={{ fontSize: '0.62rem', padding: '1px 5px' }}>
                                    {row.rankedByLabel}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                {renderTeamTrigger(row.teamId, row.teamName, row.team, 22)}
                                {!isFullMode && row.isOwn && (
                                  <span className="badge badge-unlocked" style={{ fontSize: '0.6rem', padding: '1px 5px' }}>
                                    You
                                  </span>
                                )}
                              </div>
                            </td>
                            {projection.columns.showProgression && (
                              <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                {row.canSeeStage && row.progressionTierLabel ? (
                                  <div>
                                    <strong>{row.progressionTierLabel}</strong>
                                    {row.progressionReachedTileId ? ` (${row.progressionReachedTileId})` : ''}
                                    {row.progressionReachedAt && (
                                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                        {new Date(row.progressionReachedAt).toLocaleString()}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  '—'
                                )}
                              </td>
                            )}
                            {projection.columns.showStage && (
                              <td style={{ fontSize: '0.8rem', color: row.finishedAt ? '#34d399' : 'var(--text-secondary)' }}>
                                {row.finishedAt
                                  ? `Finished (${new Date(row.finishedAt).toLocaleString()})`
                                  : row.canSeeStage
                                    ? row.stageLabel || '—'
                                    : '—'}
                              </td>
                            )}
                            {projection.columns.showBoardPoints && (
                              <td style={{ color: 'var(--text-secondary)' }}>
                                {row.formattedBoardPoints ?? '—'}
                              </td>
                            )}
                            {projection.columns.showTiles && (
                              <td style={{ color: 'var(--text-secondary)' }}>
                                {row.completedCount === null
                                  ? '—'
                                  : isFullMode
                                    ? `${row.completedCount} / ${projection.totalTilesCount}`
                                    : row.completedCount}
                              </td>
                            )}
                            {projection.columns.showTieBreaker && (
                              <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                {row.lastCompletionTime
                                  ? new Date(row.lastCompletionTime).toLocaleString()
                                  : '—'}
                              </td>
                            )}
                            {projection.columns.showScore && (
                              <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--accent-primary)' }}>
                                {row.score === null ? (
                                  '—'
                                ) : (
                                  <>
                                    <div>{row.score}</div>
                                    {renderPointsBreakdownSub(row.bonusTileScore, row.adjustmentScore)}
                                  </>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Recent Activity Feed (Full Mode Only) */}
              {isFullMode && vis.showActivityFeed && (
                <div
                  className={`card scoreboard-activity-card${projection.activityFeed.length > 0 ? ' scoreboard-activity-card--populated' : ''}`}
                >
                  <h2 style={{ fontSize: '1.15rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Clock size={18} color="var(--accent-primary)" />
                    <span>Recent Scored Activity</span>
                  </h2>

                  <div className="scoreboard-activity-scroll-shell">
                    <div className="scoreboard-activity-list">
                      {projection.activityFeed.length === 0 ? (
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>No scored activity yet.</p>
                      ) : (
                        projection.activityFeed.map((item, i) => (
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
                                  {!projection.hidePoints && item.tilePoints > 0 && (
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

          {/* Active Manual Score Adjustments (Masked for rival teams when showRivalScores is false) */}
          {isFullMode && !projection.hidePoints && projection.visibleAdjustments.length > 0 && (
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
                    {projection.visibleAdjustments.map(({ adjustment: adj, team, scopeLabel }) => (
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
                        <td style={{ color: 'var(--text-secondary)' }}>{scopeLabel}</td>
                        <td>{adj.reason}</td>
                        <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {new Date(adj.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <TeamHoverTooltip
        scorecard={hoveredScorecardInfo?.scorecard ?? null}
        hidePoints={projection.hideTotalPoints}
        isSpoilerRestricted={Boolean(hoveredScorecardInfo?.isSpoilerRestricted)}
        tooltipRef={teamTooltipRef}
        initialPointerRef={teamPointerRef}
        onDismiss={() => setHoveredScorecardTeamId(null)}
      />

      <TeamScorecardModal
        isOpen={Boolean(selectedScorecardInfo)}
        onClose={() => setSelectedScorecardTeamId(null)}
        scorecard={selectedScorecardInfo?.scorecard ?? null}
        rank={selectedScorecardInfo?.rank ?? null}
        teamScore={selectedScorecardInfo?.teamScore ?? null}
        teamTilesCompleted={selectedScorecardInfo?.teamTilesCompleted ?? null}
        hidePoints={projection.hideTotalPoints}
        isSpoilerRestricted={Boolean(selectedScorecardInfo?.isSpoilerRestricted)}
        restrictionReason={selectedScorecardInfo?.restrictionReason ?? null}
      />
    </div>
  );
};
