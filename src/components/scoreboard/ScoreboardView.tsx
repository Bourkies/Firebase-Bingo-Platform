import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Clock,
  Flag,
  Flame,
  Lock,
  Medal,
  Scale,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  buildTeamFrameStyle,
  buildTeamVerticalBarGradient,
  resolveTeamColors,
} from '../../domain/teamColors';
import { getTeamCaptainNames } from '../../domain/roster';
import type { EventAccessPolicy } from '../../domain/accessPolicy';
import type {
  ActivityTileTooltipData,
  ScoreboardViewProjection,
} from '../../domain/visibilityProjection';
import { formatSmartActivityTimestamp } from '../../utils/activityTime';
import { TeamIcon } from '../ui/TeamSwatch';
import { TeamPicker } from '../ui/TeamPicker';
import { TileIdentityEmblem } from '../board/TileIdentityEmblem';
import { computeTooltipCoords } from '../ui/FloatingPopoverTooltip';
import { ScoreboardProgressChart } from './ScoreboardProgressChart';
import { TeamHoverTooltip } from './TeamHoverTooltip';
import { TeamScorecardModal } from './TeamScorecardModal';
import { ActivityTileTooltip } from './ActivityTileTooltip';
import {
  ActivityContributorsRow,
  type ActivityContributorPlayer,
} from './ActivityContributorsRow';
import { ActivityContributorsTooltip } from './ActivityContributorsTooltip';
import type { TeamDefinition } from '../../types';

export interface ScoreboardViewProps {
  eventId: string;
  policy: EventAccessPolicy;
  projection: ScoreboardViewProjection;
  teams: Record<string, TeamDefinition>;
  selectedFilterTeam: string;
  onFilterTeamChange: (teamId: string) => void;
  showSetupBanner?: boolean;
  isPreviewEmbed?: boolean;
}

export const ScoreboardView: React.FC<ScoreboardViewProps> = ({
  eventId,
  policy,
  projection,
  teams,
  selectedFilterTeam,
  onFilterTeamChange,
  showSetupBanner = true,
  isPreviewEmbed = false,
}) => {
  const isFullMode = projection.mode === 'full';
  const isTeamLockedToOwn = policy.scoreboard.isTeamLockedToOwn;
  const userTeamId = policy.userTeamId;
  const vis = policy.scoreboard.visibilityConfig;

  const [selectedScorecardTeamId, setSelectedScorecardTeamId] = useState<string | null>(null);
  const [hoveredScorecardTeamId, setHoveredScorecardTeamId] = useState<string | null>(null);
  const teamTooltipRef = useRef<HTMLDivElement | null>(null);
  const teamPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [hoveredActivityTile, setHoveredActivityTile] = useState<ActivityTileTooltipData | null>(null);
  const tileTooltipRef = useRef<HTMLDivElement | null>(null);
  const tilePointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [hoveredContributors, setHoveredContributors] = useState<ActivityContributorPlayer[] | null>(null);
  const contribTooltipRef = useRef<HTMLDivElement | null>(null);
  const contribPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const positionTooltipEl = useCallback(
    (
      el: HTMLDivElement | null,
      pointerRef: React.MutableRefObject<{ x: number; y: number }>,
      clientX: number,
      clientY: number
    ) => {
      pointerRef.current = { x: clientX, y: clientY };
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
    },
    []
  );

  const positionTeamTooltip = useCallback(
    (clientX: number, clientY: number) =>
      positionTooltipEl(teamTooltipRef.current, teamPointerRef, clientX, clientY),
    [positionTooltipEl]
  );

  const positionTileTooltip = useCallback(
    (clientX: number, clientY: number) =>
      positionTooltipEl(tileTooltipRef.current, tilePointerRef, clientX, clientY),
    [positionTooltipEl]
  );

  const showContributorsPopover = useCallback(
    (players: ActivityContributorPlayer[], anchorRect: DOMRect) => {
      setHoveredScorecardTeamId(null);
      setHoveredActivityTile(null);
      setHoveredContributors(players);
      positionTooltipEl(
        contribTooltipRef.current,
        contribPointerRef,
        anchorRect.left,
        anchorRect.bottom - 4
      );
    },
    [positionTooltipEl]
  );

  const hideContributorsPopover = useCallback(() => setHoveredContributors(null), []);
  const hideActivityTileTooltip = useCallback(() => setHoveredActivityTile(null), []);
  const hideTeamTooltip = useCallback(() => setHoveredScorecardTeamId(null), []);

  useEffect(() => {
    setSelectedScorecardTeamId(null);
    setHoveredScorecardTeamId(null);
    setHoveredActivityTile(null);
    setHoveredContributors(null);
  }, [eventId]);

  const rankByTeamId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of projection.allRows) {
      if (row.rank !== null) {
        map[row.teamId] = row.rank;
      }
    }
    for (const row of projection.tableRows) {
      if (map[row.teamId] === undefined && row.rank !== null) {
        map[row.teamId] = row.rank;
      }
    }
    return map;
  }, [projection.allRows, projection.tableRows]);

  const hoveredScorecardInfo = projection.resolveTeamScorecard(hoveredScorecardTeamId);
  const selectedScorecardInfo = projection.resolveTeamScorecard(selectedScorecardTeamId);

  const renderTeamTrigger = (
    teamId: string,
    label: string,
    teamObj: TeamDefinition | undefined,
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
        <span
          className="team-scorecard-trigger-label"
          style={{ fontSize: '1.12rem', fontWeight: 700, minWidth: 0 }}
        >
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

  const showFullEmptyState =
    projection.allRows.length === 0 && projection.tableRows.length === 0;
  const podiumIcons = [
    <Trophy key="1" size={20} color="#fbbf24" />,
    <Medal key="2" size={20} color="#94a3b8" />,
    <Award key="3" size={20} color="#d97706" />,
  ];
  const podiumTitles = ['1st Place', '2nd Place', '3rd Place'];

  const showTimeline =
    vis.showProgressChart &&
    (isFullMode || vis.showRivalScores || Boolean(userTeamId)) &&
    projection.chartTeamIds.length > 0;
  const showActivityFeed = vis.showActivityFeed;

  const standingsColCount =
    2 + // Rank + Team
    (projection.columns.showProgression ? 1 : 0) +
    (projection.columns.showStage ? 1 : 0) +
    (projection.columns.showBoardPoints ? 1 : 0) +
    (projection.columns.showTiles ? 1 : 0) +
    (projection.columns.showTieBreaker ? 1 : 0) +
    (projection.columns.showScore ? 1 : 0);

  return (
    <div className="scoreboard-container">
      {showSetupBanner && isFullMode && policy.scoreboard.showSetupModeWarning && (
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
            fontSize: '0.9rem',
          }}
        >
          <AlertTriangle size={18} />
          <span>SETUP MODE IS ON — Scoreboard is hidden from non-God-View users.</span>
        </div>
      )}

      {/* Always Card-Free Header */}
      <div className="sb-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
          <Trophy size={26} color="var(--accent-primary)" style={{ flexShrink: 0 }} />
          <h1 className="sb-page-title">Championship Scoreboard</h1>
        </div>

        {!isTeamLockedToOwn && projection.filterableTeams.length > 0 && (
          <div className="sb-header-filter">
            <label
              htmlFor={isPreviewEmbed ? 'preview-team-filter' : 'overview-team-filter'}
              style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', flexShrink: 0 }}
            >
              Filter View:
            </label>
            <TeamPicker
              id={isPreviewEmbed ? 'preview-team-filter' : 'overview-team-filter'}
              ariaLabel="Filter scoreboard by team"
              teams={projection.filterableTeams}
              value={selectedFilterTeam}
              onChange={onFilterTeamChange}
              ownTeamId={userTeamId}
              includeAllOption
              allOptionLabel="All Teams"
              rankByTeamId={rankByTeamId}
              maxTriggerWidth="240px"
            />
          </div>
        )}
      </div>

      {!isFullMode && projection.isUsingPreviewStandingsFallback && !isPreviewEmbed && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.6rem 0.9rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(56, 189, 248, 0.1)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            color: '#7dd3fc',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Lock size={14} />
          <span>
            Preview computed live from current team progress — <code>standings/summary</code> has not synced yet.
          </span>
        </div>
      )}

      {showFullEmptyState ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <Trophy size={30} color="#f59e0b" style={{ marginBottom: '0.75rem' }} />
          <h2 style={{ fontSize: '1.25rem', margin: '0 0 0.45rem 0' }}>
            {isFullMode ? 'No Teams Registered Yet' : 'Standings Pending'}
          </h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.88rem' }}>
            {isFullMode
              ? 'Teams and scoreboard standings will appear once registered.'
              : 'Standings will appear once the first progression sync runs.'}
          </p>
        </div>
      ) : (
        <>
          {/* Top 3 Podium Cards (Gradient Frame borders + B2 Own-Team Wash + Podium Icons) */}
          <div className="sb-podium-grid">
            {projection.podiumRows.map((row, idx) => {
              const tc = resolveTeamColors(row.team);
              return (
                <div
                  key={row.teamId}
                  className={`card ta-frame${row.isOwn ? ' ta-frame--own' : ''}`}
                  style={buildTeamFrameStyle(tc) as React.CSSProperties}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.65rem',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.9rem' }}>
                      {podiumIcons[idx]}
                      <span>{podiumTitles[idx] || (row.rank !== null ? `#${row.rank}` : '—')}</span>
                      {(projection.hasMixedCriteria || projection.hasTileProgression) && row.rankedByLabel && (
                        <span className="badge badge-unlocked" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                          {row.rankedByLabel}
                        </span>
                      )}
                    </span>
                    <span className="badge badge-unlocked" style={{ fontSize: '0.86rem', padding: '3px 9px' }}>
                      {row.heroBadge}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.35rem', minWidth: 0 }}>
                    {renderTeamTrigger(row.teamId, row.teamName, row.team, 26, true)}
                  </div>
                  {projection.hasTileProgression && row.canSeeStage && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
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
                    <div
                      style={{
                        fontSize: '0.8rem',
                        color: row.finishedAt ? '#34d399' : 'var(--text-secondary)',
                        marginBottom: isFullMode ? '0.35rem' : undefined,
                      }}
                    >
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
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.65rem' }}>
                        {captainNames.length > 1 ? 'Captains' : 'Captain'}: {captainNames.length > 0 ? captainNames.join(', ') : 'None'} • {row.team.roster.length || row.team.members.length} Members
                      </div>
                    );
                  })()}
                  {isFullMode && row.canSeeScores && row.completedCount !== null && row.completionPercentage !== null && (
                    <>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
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

          {/* Legacy Race Mode: Most Total Points (Excl. 1st & 2nd) */}
          {projection.exclTop2Leader && (
            <div
              className="card"
              style={{
                marginBottom: '1.25rem',
                padding: '0.8rem 1.15rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                borderColor: 'rgba(245, 158, 11, 0.4)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.88rem' }}>
                <Flame size={17} color="#f59e0b" />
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

          {/* 2D Timeline Chart with Expandable Teams & Legend */}
          {showTimeline && (
            <ScoreboardProgressChart
              chartSeries={projection.chartSeries}
              chartTeamIds={projection.chartTeamIds}
              teams={teams}
              hidePoints={projection.hideTotalPoints}
              canSeeContributors={policy.scoreboard.canSeeContributorNames}
              resetKey={`${eventId}:${selectedFilterTeam}:${isFullMode ? 'full' : 'so'}`}
              ownTeamId={userTeamId}
              rankByTeamId={rankByTeamId}
            />
          )}

          {/* Split Standings + Activity Feed */}
          <div className="scoreboard-split-wrap">
            <div
              className="scoreboard-split-grid"
              style={!showActivityFeed ? { gridTemplateColumns: '1fr' } : undefined}
            >
              <div className="card scoreboard-standings-card">
                <h2
                  style={{
                    fontSize: '1.12rem',
                    marginBottom: '0.85rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <TrendingUp size={18} color="var(--accent-primary)" />
                  <span>Standings</span>
                </h2>
                <div
                  className="table-scroll-region"
                  role="region"
                  aria-label="Standings"
                  tabIndex={0}
                >
                  <table className="sortable-table" style={{ minInlineSize: isFullMode ? '420px' : '400px' }}>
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
                            Score
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {projection.tableRows.map((row, idx) => {
                        const tc = resolveTeamColors(row.team);
                        const prevRow = idx > 0 ? projection.tableRows[idx - 1] : null;
                        const rankGap =
                          prevRow && row.rank !== null && prevRow.rank !== null
                            ? row.rank - prevRow.rank - 1
                            : 0;
                        const showUnknownGap = prevRow !== null && row.isOwn && row.rank === null;
                        return (
                          <React.Fragment key={row.teamId}>
                            {(rankGap > 0 || showUnknownGap) && (
                              <tr className="sb-rank-gap-row">
                                <td colSpan={standingsColCount}>
                                  {rankGap > 0
                                    ? `··· ${rankGap} ${rankGap === 1 ? 'team' : 'teams'} hidden ···`
                                    : '··· teams hidden ···'}
                                </td>
                              </tr>
                            )}
                            <tr
                              className={row.isOwn ? 'sb-own-row' : undefined}
                              style={
                                row.isOwn
                                  ? ({
                                      '--team-primary': tc.primary,
                                      '--team-secondary': tc.secondary,
                                    } as React.CSSProperties)
                                  : undefined
                              }
                            >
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
                                    background: buildTeamVerticalBarGradient(tc),
                                  }}
                                />
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                  <span>{row.rank !== null ? `#${row.rank}` : '4+'}</span>
                                  {projection.hasMixedCriteria && row.rankedByLabel && (
                                    <span className="badge badge-unlocked" style={{ fontSize: '0.62rem', padding: '1px 5px' }}>
                                      {row.rankedByLabel}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td>
                                {renderTeamTrigger(row.teamId, row.teamName, row.team, 22)}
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
                                    : `${row.completedCount} / ${projection.totalTilesCount}`}
                                </td>
                              )}
                              {projection.columns.showTieBreaker && (
                                <td style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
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
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Activity Feed (Decoupled from Board Visibility!) */}
              {showActivityFeed && (
                <div
                  className={`card scoreboard-activity-card${projection.activityFeed.length > 0 ? ' scoreboard-activity-card--populated' : ''}`}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      marginBottom: '0.85rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <h2
                      style={{
                        fontSize: '1.12rem',
                        margin: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <Clock size={18} color="var(--accent-primary)" />
                      <span>Activity Feed</span>
                    </h2>
                    {projection.hasMaskedActivityItems && (
                      <span className="badge badge-locked" style={{ fontSize: '0.68rem' }}>
                        <Lock size={11} /> Later Boards Masked
                      </span>
                    )}
                  </div>

                  <div className="scoreboard-activity-scroll-shell">
                    <div className="scoreboard-activity-list">
                      {projection.activityFeed.length === 0 ? (
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                          No scored activity yet.
                        </p>
                      ) : (
                        projection.activityFeed.map((item, i) => {
                          const isOwn = Boolean(userTeamId && item.teamId === userTeamId);
                          const timeLabel = formatSmartActivityTimestamp(item.timestamp, nowMs);
                          const canShowContribs =
                            (policy.scoreboard.canSeeContributorNames || isOwn) &&
                            item.playerDetails.length > 0;
                          const handleTeamEnter = (e: React.MouseEvent<HTMLButtonElement>) => {
                            setHoveredActivityTile(null);
                            setHoveredContributors(null);
                            teamPointerRef.current = { x: e.clientX, y: e.clientY };
                            setHoveredScorecardTeamId(item.teamId);
                            positionTeamTooltip(e.clientX, e.clientY);
                          };
                          const handleTeamClick = () => {
                            setHoveredScorecardTeamId(null);
                            setHoveredActivityTile(null);
                            setHoveredContributors(null);
                            setSelectedScorecardTeamId(item.teamId);
                          };
                          const handleTileEnter = (e: React.MouseEvent<HTMLDivElement>) => {
                            const tipData = projection.resolveActivityTileTooltip(item);
                            if (!tipData) return;
                            setHoveredScorecardTeamId(null);
                            setHoveredContributors(null);
                            tilePointerRef.current = { x: e.clientX, y: e.clientY };
                            setHoveredActivityTile(tipData);
                            positionTileTooltip(e.clientX, e.clientY);
                          };
                          const handleTileFocus = (e: React.FocusEvent<HTMLDivElement>) => {
                            const tipData = projection.resolveActivityTileTooltip(item);
                            if (!tipData) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredScorecardTeamId(null);
                            setHoveredContributors(null);
                            tilePointerRef.current = { x: rect.left, y: rect.bottom };
                            setHoveredActivityTile(tipData);
                            positionTileTooltip(rect.left, rect.bottom);
                          };

                          return (
                            <div
                              key={`${item.teamId}_${item.tileId || 'masked'}_${item.timestamp}_${i}`}
                              className={`scoreboard-activity-r4c ta-frame ta-frame--elevated${isOwn ? ' ta-frame--own' : ''}`}
                              style={
                                buildTeamFrameStyle({
                                  primary: item.teamColor,
                                  secondary: item.teamSecondaryColor || item.teamColor,
                                }) as React.CSSProperties
                              }
                            >
                              <div className="scoreboard-activity-r4c-team">
                                <button
                                  type="button"
                                  className="scoreboard-activity-team-icon-btn"
                                  aria-label={`View scorecard for ${item.teamName}`}
                                  onClick={handleTeamClick}
                                  onMouseEnter={handleTeamEnter}
                                  onMouseMove={(e) => positionTeamTooltip(e.clientX, e.clientY)}
                                  onMouseLeave={hideTeamTooltip}
                                >
                                  <TeamIcon
                                    team={{
                                      name: item.teamName,
                                      primaryColor: item.teamColor,
                                      secondaryColor: item.teamSecondaryColor,
                                      iconUrl: item.teamIconUrl,
                                      iconExpression: item.teamIconExpression,
                                      iconCrop: item.teamIconCrop,
                                    }}
                                    size={40}
                                  />
                                </button>
                                <div className="scoreboard-activity-r4c-team-body">
                                  <button
                                    type="button"
                                    className="scoreboard-activity-team-name-btn"
                                    onClick={handleTeamClick}
                                    onMouseEnter={handleTeamEnter}
                                    onMouseMove={(e) => positionTeamTooltip(e.clientX, e.clientY)}
                                    onMouseLeave={hideTeamTooltip}
                                  >
                                    <span className="scoreboard-activity-team-name">
                                      {item.teamName}
                                    </span>
                                  </button>
                                  {timeLabel && (
                                    <div
                                      className="scoreboard-activity-time"
                                      title={new Date(item.timestamp).toLocaleString()}
                                    >
                                      {timeLabel}
                                    </div>
                                  )}
                                  {canShowContribs && (
                                    <ActivityContributorsRow
                                      players={item.playerDetails}
                                      onShowPopover={showContributorsPopover}
                                      onHidePopover={hideContributorsPopover}
                                    />
                                  )}
                                </div>
                              </div>

                              <div
                                className="scoreboard-activity-r4c-tile"
                                tabIndex={0}
                                onMouseEnter={handleTileEnter}
                                onMouseMove={(e) => positionTileTooltip(e.clientX, e.clientY)}
                                onMouseLeave={hideActivityTileTooltip}
                                onFocus={handleTileFocus}
                                onBlur={hideActivityTileTooltip}
                              >
                                <div className="scoreboard-activity-r4c-tile-body">
                                  <div
                                    className={`scoreboard-activity-tile-name${item.isMasked ? ' is-masked' : ''}`}
                                  >
                                    {item.tileName}
                                  </div>
                                  {((!item.isMasked && item.tileId) ||
                                    (!projection.hidePoints && item.tilePoints > 0)) && (
                                    <div className="scoreboard-activity-r4c-tile-meta">
                                      {!item.isMasked && item.tileId && (
                                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                          {item.tileId}
                                        </span>
                                      )}
                                      {!projection.hidePoints && item.tilePoints > 0 && (
                                        <span className="badge badge-unlocked" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                                          {item.tilePoints} pts
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                                {item.isMasked ? (
                                  <span className="sb-masked-emblem" aria-label="Masked locked board tile">
                                    <Lock size={18} />
                                  </span>
                                ) : (
                                  <TileIdentityEmblem stamp={item.tileIconStamp} size={38} />
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Active Manual Score Adjustments */}
          {isFullMode && !projection.hidePoints && projection.visibleAdjustments.length > 0 && (
            <div className="card" style={{ marginTop: '1.5rem' }}>
              <h2 style={{ fontSize: '1.12rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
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
                    {projection.visibleAdjustments.map(({ adjustment: adj, team, scopeLabel }) => {
                      const isOwn = Boolean(userTeamId && adj.teamId === userTeamId);
                      const tc = resolveTeamColors(team);
                      return (
                        <tr
                          key={adj.id}
                          className={isOwn ? 'sb-own-row' : undefined}
                          style={
                            isOwn
                              ? ({
                                  '--team-primary': tc.primary,
                                  '--team-secondary': tc.secondary,
                                } as React.CSSProperties)
                              : undefined
                          }
                        >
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
                      );
                    })}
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
        onDismiss={hideTeamTooltip}
      />

      <ActivityTileTooltip
        tooltip={hoveredActivityTile}
        tooltipRef={tileTooltipRef}
        initialPointerRef={tilePointerRef}
        onDismiss={hideActivityTileTooltip}
      />

      <ActivityContributorsTooltip
        players={hoveredContributors}
        tooltipRef={contribTooltipRef}
        initialPointerRef={contribPointerRef}
        onDismiss={hideContributorsPopover}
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
