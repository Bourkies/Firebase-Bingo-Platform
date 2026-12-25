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
  Eye,
  AlertTriangle,
  Home,
} from 'lucide-react';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { useUIStore } from '../../stores/uiStore';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { buildScoreboard } from '../../domain/scoring';
import { resolveTeamColors } from '../../domain/teamColors';
import { TeamColorSwatch, TeamIcon } from '../../components/ui/TeamSwatch';

export const ScoreboardPage: React.FC = () => {
  const { config, tiles } = useEventStore();
  const { teams, teamProgress } = useTeamStore();
  const togglePrivilegedViewMode = useAuthStore((s) => s.togglePrivilegedViewMode);
  const setCurrentRoute = useUIStore((s) => s.setCurrentRoute);
  const policy = useEventAccessPolicy();

  const isTeamLockedToOwn = policy.scoreboard.isTeamLockedToOwn;
  const userTeamId = policy.userTeamId;

  const [selectedFilterTeam, setSelectedFilterTeam] = useState<string>('all');
  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);

  useEffect(() => {
    if (isTeamLockedToOwn) {
      setSelectedFilterTeam(userTeamId || '');
    } else {
      setSelectedFilterTeam((prev) => prev || 'all');
    }
  }, [isTeamLockedToOwn, userTeamId]);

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
        rules: { scoreOnVerifiedOnly },
        filterTeamId: selectedFilterTeam !== 'all' ? selectedFilterTeam : null,
      }),
    [visibleTeamsRecord, teamProgress, tiles, scoreOnVerifiedOnly, selectedFilterTeam]
  );

  const visibleRankedTeams = scoreboard.standings;
  const chartSeries = scoreboard.chartSeries;
  const teamMvps = scoreboard.teamMvps;
  const activityFeed = scoreboard.activityFeed;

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
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setCurrentRoute('home')}
          >
            <Home size={15} />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  // Setup / Censored / Disabled Guards (enforced in Fair-Play mode too)
  if (policy.scoreboard.blockedReason !== null) {
    const blockedTitle =
      policy.scoreboard.blockedReason === 'setup_mode'
        ? 'Event Under Preparation'
        : policy.scoreboard.blockedReason === 'censored'
          ? 'Event Not Started'
          : 'Scoreboard Unavailable';
    const blockedMessage =
      policy.scoreboard.blockedReason === 'disabled'
        ? 'The event administrator has disabled the overview page.'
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
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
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
              return (
                <div
                  key={entry.team.id}
                  className="card rune-glow"
                  style={{
                    borderLeft: `6px solid ${tc.primary}`,
                    borderTop: tc.isSolid ? undefined : `2px solid ${tc.secondary}`,
                  }}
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.35rem' }}>
                    <TeamIcon team={entry.team} size={26} />
                    <h3 style={{ margin: 0, fontSize: '1.2rem' }}>{entry.team.name}</h3>
                  </div>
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

          {/* Points Over Time Stepped Chart */}
          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <h2 style={{ fontSize: '1.15rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <TrendingUp size={18} color="var(--accent-primary)" />
                <span>Points Over Time</span>
              </h2>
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

                  {/* Stepped Lines per Team (dashed trim overlay for two-tone teams) */}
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
                              r={hoveredPointIdx === idx ? 6 : 4.2}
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
                            <TeamIcon team={entry.team} size={22} />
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
                      borderTop:
                        m.teamSecondaryColor && m.teamSecondaryColor !== m.teamColor
                          ? `2px solid ${m.teamSecondaryColor}`
                          : undefined,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <TeamIcon
                        team={{
                          name: m.teamName,
                          primaryColor: m.teamColor,
                          secondaryColor: m.teamSecondaryColor,
                          iconUrl: m.teamIconUrl,
                        }}
                        size={20}
                      />
                      <strong style={{ color: m.teamColor }}>{m.teamName}</strong>
                    </div>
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
