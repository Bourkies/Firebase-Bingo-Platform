import React, { useMemo, useState, useEffect } from 'react';
import {
  Trophy,
  Medal,
  Award,
  TrendingUp,
  Clock,
  ExternalLink,
  Flame,
  Lock,
} from 'lucide-react';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { isEventMod } from '../../types/user';
import {
  calculateScoreboardData,
  buildScoreChartSeries,
  calculateTeamMvps,
} from '../../utils/scoreboard';

export const ScoreboardPage: React.FC = () => {
  const { config, tiles } = useEventStore();
  const { teams, teamProgress } = useTeamStore();
  const { userProfile, eventMember, privilegedViewMode } = useAuthStore();

  const modUser = isEventMod(userProfile, eventMember);
  const isAdminGodView = modUser && privilegedViewMode === 'god_view';
  const isPrivateBoard = config.boardVisibility === 'private';
  const isCensored = Boolean(config.censorTilesBeforeEvent && !isAdminGodView);
  const userTeamId = eventMember?.teamId ?? null;

  const [selectedFilterTeam, setSelectedFilterTeam] = useState<string>('all');
  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);

  useEffect(() => {
    if (isPrivateBoard && !isAdminGodView) {
      setSelectedFilterTeam(userTeamId || '');
    }
  }, [isPrivateBoard, isAdminGodView, userTeamId]);

  const totalTilesCount = Object.keys(tiles).length || 1;
  const scoreOnVerifiedOnly = config.scoreOnVerifiedOnly !== false;

  const rankedTeams = useMemo(
    () => calculateScoreboardData(teams, teamProgress, tiles, scoreOnVerifiedOnly),
    [teams, teamProgress, tiles, scoreOnVerifiedOnly]
  );

  const visibleRankedTeams = useMemo(() => {
    if (isPrivateBoard && !isAdminGodView) {
      return userTeamId ? rankedTeams.filter((r) => r.team.id === userTeamId) : [];
    }
    return rankedTeams;
  }, [rankedTeams, isPrivateBoard, isAdminGodView, userTeamId]);

  const visibleTeamsRecord = useMemo(() => {
    if (isPrivateBoard && !isAdminGodView) {
      return userTeamId && teams[userTeamId] ? { [userTeamId]: teams[userTeamId] } : {};
    }
    return teams;
  }, [teams, isPrivateBoard, isAdminGodView, userTeamId]);

  const chartSeries = useMemo(
    () => buildScoreChartSeries(visibleTeamsRecord, teamProgress, tiles, scoreOnVerifiedOnly),
    [visibleTeamsRecord, teamProgress, tiles, scoreOnVerifiedOnly]
  );

  const chartTeamIds = useMemo(() => {
    if (selectedFilterTeam && selectedFilterTeam !== 'all') {
      return visibleTeamsRecord[selectedFilterTeam] ? [selectedFilterTeam] : [];
    }
    return visibleRankedTeams.map((r) => r.team.id);
  }, [selectedFilterTeam, visibleTeamsRecord, visibleRankedTeams]);

  const teamMvps = useMemo(() => {
    const targetRanked =
      selectedFilterTeam && selectedFilterTeam !== 'all'
        ? visibleRankedTeams.filter((r) => r.team.id === selectedFilterTeam)
        : visibleRankedTeams;
    return calculateTeamMvps(targetRanked, teamProgress, tiles, scoreOnVerifiedOnly);
  }, [selectedFilterTeam, visibleRankedTeams, teamProgress, tiles, scoreOnVerifiedOnly]);

  const activityFeed = useMemo(() => {
    const feed: Array<{
      teamId: string;
      teamName: string;
      teamColor: string;
      tileId: string;
      tileName: string;
      status: string;
      timestamp: number;
      players: string[];
      evidenceUrl?: string | null;
    }> = [];

    Object.values(visibleTeamsRecord).forEach((team) => {
      if (selectedFilterTeam !== 'all' && team.id !== selectedFilterTeam) return;
      const progress = teamProgress[team.id];
      if (!progress) return;
      Object.entries(progress.tileStates || {}).forEach(([tileId, state]) => {
        const isScored = scoreOnVerifiedOnly
          ? state.status === 'verified'
          : state.status === 'verified' || state.status === 'submitted';
        if (!isScored) return;

        feed.push({
          teamId: team.id,
          teamName: team.name,
          teamColor: team.color,
          tileId,
          tileName: tiles[tileId]?.name || tileId,
          status: state.status,
          timestamp: state.completedAt || state.verifiedAt || state.timestamp || 0,
          players: state.players || [],
          evidenceUrl: state.evidenceUrl || state.evidence?.[0]?.url || null,
        });
      });
    });

    return feed.sort((a, b) => b.timestamp - a.timestamp).slice(0, 25);
  }, [visibleTeamsRecord, selectedFilterTeam, teamProgress, tiles, scoreOnVerifiedOnly]);

  // Setup / Disabled / Censored Guards
  if ((config.enableOverviewPage === false || config.setupModeEnabled || isCensored) && !modUser) {
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
        <div className="card" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
          <Lock size={40} color="var(--warning)" style={{ marginBottom: '0.75rem' }} />
          <h2 style={{ margin: '0 0 0.5rem 0' }}>
            {isCensored || config.setupModeEnabled ? 'Event Not Started' : 'Scoreboard Unavailable'}
          </h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            {isCensored || config.setupModeEnabled
              ? 'The scoreboard and activity feed are hidden until the event begins.'
              : 'The event administrator has disabled the overview page.'}
          </p>
        </div>
      </div>
    );
  }

  // Stepped SVG Chart Bounds
  const chartW = 760;
  const chartH = 260;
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

  const toX = (ts: number) => padL + ((ts - minTs) / spanTs) * plotW;
  const toY = (val: number) => padT + plotH - (val / maxScore) * plotH;

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1450px', margin: '0 auto', width: '100%' }}>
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
            Standings ranked by total points, then earliest completion tie-breaker.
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
            disabled={isPrivateBoard && !isAdminGodView}
            value={selectedFilterTeam}
            onChange={(e) => setSelectedFilterTeam(e.target.value)}
          >
            {!(isPrivateBoard && !isAdminGodView) && <option value="all">All Teams</option>}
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
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '1.25rem',
              marginBottom: '1.5rem',
            }}
          >
            {visibleRankedTeams.slice(0, 3).map((entry, idx) => {
              const icons = [
                <Trophy key="1" size={22} color="#fbbf24" />,
                <Medal key="2" size={22} color="#94a3b8" />,
                <Award key="3" size={22} color="#d97706" />,
              ];
              const titles = ['1st Place', '2nd Place', '3rd Place'];
              return (
                <div
                  key={entry.team.id}
                  className="card rune-glow"
                  style={{ borderLeft: `5px solid ${entry.team.color}` }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                      {icons[idx]}
                      {titles[idx]}
                    </span>
                    <span className="badge badge-unlocked" style={{ fontSize: '1rem', padding: '4px 10px' }}>
                      {entry.score} PTS
                    </span>
                  </div>
                  <h3 style={{ margin: '0 0 0.35rem 0', fontSize: '1.2rem' }}>{entry.team.name}</h3>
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
                    <div style={{ width: `${entry.completionPercentage}%`, height: '100%', backgroundColor: entry.team.color }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Points Over Time Stepped Chart */}
          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <h2 style={{ fontSize: '1.15rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <TrendingUp size={18} color="var(--accent-primary)" />
                <span>Points Over Time</span>
              </h2>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                {chartTeamIds.map((tid) => (
                  <span key={tid} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem' }}>
                    <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: teams[tid]?.color || '#fff' }} />
                    <span>{teams[tid]?.name || tid}</span>
                  </span>
                ))}
              </div>
            </div>

            {chartSeries.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                No scored completions recorded yet for the chart.
              </div>
            ) : (
              <div style={{ width: '100%', overflowX: 'auto' }}>
                <svg viewBox={`0 0 ${chartW} ${chartH}`} style={{ width: '100%', minWidth: '520px', height: '240px' }}>
                  {/* Y Gridlines */}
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

                  {/* X-axis day endpoints */}
                  <text x={padL} y={chartH - 10} fill="var(--text-muted)" fontSize={11}>
                    {new Date(minTs).toLocaleDateString()}
                  </text>
                  <text x={chartW - padR} y={chartH - 10} textAnchor="end" fill="var(--text-muted)" fontSize={11}>
                    {new Date(maxTs).toLocaleDateString()}
                  </text>

                  {/* Stepped Lines per Team */}
                  {chartTeamIds.map((tid) => {
                    const color = teams[tid]?.color || '#38bdf8';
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
                        <path d={d} fill="none" stroke={color} strokeWidth={2.5} />
                        {pts.map((p, idx) =>
                          p.activeTeamId === tid ? (
                            <circle
                              key={idx}
                              cx={toX(p.timestamp)}
                              cy={toY(p.scores[tid] || 0)}
                              r={hoveredPointIdx === idx ? 6 : 4}
                              fill={color}
                              stroke="#0f172a"
                              strokeWidth={1.5}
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
                    <strong>{chartSeries[hoveredPointIdx].scores[chartSeries[hoveredPointIdx].activeTeamId]} pts</strong> on{' '}
                    {new Date(chartSeries[hoveredPointIdx].timestamp).toLocaleString()}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Main Grid: Complete Standings + Activity Feed */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
              gap: '1.5rem',
            }}
          >
            {/* Standings Table */}
            <div className="card">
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
                      <th scope="col">Tiles</th>
                      <th scope="col">Tie-Breaker (Last Scored)</th>
                      <th scope="col" style={{ textAlign: 'right' }}>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRankedTeams.map((entry, idx) => (
                      <tr key={entry.team.id}>
                        <td style={{ fontWeight: 700 }}>#{idx + 1}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: entry.team.color }} />
                            <strong>{entry.team.name}</strong>
                          </div>
                        </td>
                        <td style={{ color: 'var(--text-secondary)' }}>
                          {entry.completedCount} / {totalTilesCount}
                        </td>
                        <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {entry.lastCompletionTime
                            ? new Date(entry.lastCompletionTime).toLocaleString()
                            : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--accent-primary)' }}>
                          {entry.score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recent Activity Feed */}
            <div className="card">
              <h2 style={{ fontSize: '1.15rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={18} color="var(--accent-primary)" />
                <span>Recent Scored Activity</span>
              </h2>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '420px', overflowY: 'auto' }}>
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
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <strong style={{ color: item.teamColor, fontSize: '0.85rem' }}>{item.teamName}</strong>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>{item.tileId}</span>
                          <span className={`badge badge-${item.status.replace('_', '-')}`} style={{ fontSize: '0.68rem' }}>
                            {item.status}
                          </span>
                        </div>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{item.tileName}</div>
                        {userProfile && item.players.length > 0 && (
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

          {/* Per-Team MVPs Section */}
          {teamMvps.length > 0 && (
            <div className="card" style={{ marginTop: '1.5rem' }}>
              <h2 style={{ fontSize: '1.15rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Flame size={20} color="#f59e0b" />
                <span>Team MVPs (Split Points & Tiles)</span>
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                {teamMvps.map((m) => (
                  <div
                    key={m.teamId}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-surface-elevated)',
                      borderLeft: `4px solid ${m.teamColor}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <strong style={{ color: m.teamColor }}>{m.teamName}</strong>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Most Points</span>
                      <strong>
                        {m.pointsMvp.name} ({m.pointsMvp.value.toFixed(1)})
                      </strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Most Tiles</span>
                      <strong>
                        {m.tilesMvp.name} ({m.tilesMvp.value})
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
