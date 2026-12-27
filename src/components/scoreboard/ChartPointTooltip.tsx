import React from 'react';
import { FloatingPopoverTooltip } from '../ui/FloatingPopoverTooltip';
import { TileIdentityEmblem } from '../board/TileIdentityEmblem';
import { TeamIcon } from '../ui/TeamSwatch';
import type { ScoreChartPoint } from '../../domain/scoring';
import type { TeamDefinition } from '../../types';

const MAX_TOOLTIP_ITEMS = 4;

export interface ChartPointTooltipProps {
  points: ScoreChartPoint[];
  teams: Record<string, TeamDefinition>;
  hidePoints: boolean;
  canSeeContributors: boolean;
  tooltipRef: React.MutableRefObject<HTMLDivElement | null>;
  initialPointerRef: React.MutableRefObject<{ x: number; y: number }>;
  onDismiss: () => void;
}

export const ChartPointTooltip: React.FC<ChartPointTooltipProps> = ({
  points,
  teams,
  hidePoints,
  canSeeContributors,
  tooltipRef,
  initialPointerRef,
  onDismiss,
}) => {
  if (points.length === 0) return null;

  const visiblePoints = points.slice(0, MAX_TOOLTIP_ITEMS);
  const hiddenCount = Math.max(0, points.length - visiblePoints.length);
  const identityKey = visiblePoints
    .map((p) => `${p.activeTeamId}_${p.timestamp}_${p.kind}_${p.tileId ?? ''}`)
    .join('|');
  const unit = hidePoints ? 'tiles' : 'pts';

  return (
    <FloatingPopoverTooltip
      isVisible={true}
      identityKey={identityKey}
      tooltipRef={tooltipRef}
      initialPointerRef={initialPointerRef}
      onDismiss={onDismiss}
      className="board-tile-tooltip chart-point-tooltip"
    >
      {visiblePoints.map((pt, idx) => {
        const team = teams[pt.activeTeamId];
        const teamName = team?.name || pt.activeTeamId;
        const teamColor = team?.primaryColor || team?.color || 'var(--text-primary)';
        const newTotal = pt.scores[pt.activeTeamId] ?? 0;
        const formattedDelta = pt.delta > 0 ? `+${pt.delta}` : `${pt.delta}`;
        const isPositive = pt.delta >= 0;
        const isAdjustment = pt.kind === 'adjustment';

        return (
          <div
            key={`${pt.activeTeamId}_${pt.timestamp}_${pt.kind}_${pt.tileId ?? idx}`}
            className="chart-point-tooltip-item"
          >
            <div className="team-hover-tooltip-header">
              <TeamIcon team={team} size={18} />
              <strong style={{ color: teamColor, fontSize: '0.86rem' }}>{teamName}</strong>
              {pt.isBonusTile && (
                <span
                  className="badge"
                  style={{
                    marginLeft: 'auto',
                    fontSize: '0.62rem',
                    padding: '1px 6px',
                    backgroundColor: 'rgba(245, 158, 11, 0.2)',
                    color: '#fbbf24',
                  }}
                >
                  Bonus
                </span>
              )}
              {isAdjustment && (
                <span
                  className="badge"
                  style={{
                    marginLeft: 'auto',
                    fontSize: '0.62rem',
                    padding: '1px 6px',
                    backgroundColor: 'rgba(56, 189, 248, 0.16)',
                    color: '#7dd3fc',
                  }}
                >
                  Adjustment
                </span>
              )}
            </div>

            {isAdjustment ? (
              <>
                <div className="chart-point-tooltip-title">Score Adjustment</div>
                {pt.reason && <div className="chart-point-tooltip-reason">{pt.reason}</div>}
              </>
            ) : pt.tileIconStamp ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                <TileIdentityEmblem stamp={pt.tileIconStamp} size={36} />
                <div className="chart-point-tooltip-title">
                  {pt.tileId ? `${pt.tileId}: ${pt.tileName || pt.tileId}` : pt.tileName || 'Scored Tile'}
                </div>
              </div>
            ) : (
              <div className="chart-point-tooltip-title">
                {pt.tileId ? `${pt.tileId}: ${pt.tileName || pt.tileId}` : pt.tileName || 'Scored Tile'}
              </div>
            )}

            <div className="team-hover-tooltip-rows">
              <div className="team-hover-tooltip-row">
                <span className="team-hover-tooltip-label">New Total</span>
                <span className="team-hover-tooltip-val">
                  {newTotal} {unit}{' '}
                  <span
                    className={`chart-point-tooltip-delta ${
                      isPositive
                        ? 'chart-point-tooltip-delta--pos'
                        : 'chart-point-tooltip-delta--neg'
                    }`}
                  >
                    ({formattedDelta})
                  </span>
                </span>
              </div>

              {!isAdjustment && canSeeContributors && pt.players.length > 0 && (
                <div className="team-hover-tooltip-row">
                  <span className="team-hover-tooltip-label">Contributors</span>
                  <span className="team-hover-tooltip-val">{pt.players.join(', ')}</span>
                </div>
              )}

              <div className="team-hover-tooltip-row">
                <span className="team-hover-tooltip-label">Time</span>
                <span className="team-hover-tooltip-val" style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>
                  {new Date(pt.timestamp).toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        );
      })}

      {hiddenCount > 0 && (
        <div className="board-tile-tooltip-meta" style={{ textAlign: 'center' }}>
          +{hiddenCount} more at this point
        </div>
      )}
    </FloatingPopoverTooltip>
  );
};
