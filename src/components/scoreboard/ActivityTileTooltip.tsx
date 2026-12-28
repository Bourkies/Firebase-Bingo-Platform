import React from 'react';
import { Lock } from 'lucide-react';
import type { ActivityTileTooltipData } from '../../domain/visibilityProjection';
import { FloatingPopoverTooltip } from '../ui/FloatingPopoverTooltip';
import { TileDescriptionMarkdown } from '../board/TileDescriptionMarkdown';
import { TileIdentityEmblem } from '../board/TileIdentityEmblem';

export interface ActivityTileTooltipProps {
  tooltip: ActivityTileTooltipData | null;
  tooltipRef: React.MutableRefObject<HTMLDivElement | null>;
  initialPointerRef: React.MutableRefObject<{ x: number; y: number }>;
  onDismiss: () => void;
}

/**
 * Visibility-aware, status-free hover tooltip for Activity Feed tiles.
 * Never renders tile verification status (`verified`/`submitted`) or admin feedback,
 * and keeps locked-board masked tiles strictly spoiler-safe.
 */
export const ActivityTileTooltip: React.FC<ActivityTileTooltipProps> = ({
  tooltip,
  tooltipRef,
  initialPointerRef,
  onDismiss,
}) => {
  if (!tooltip) return null;

  const identityKey =
    tooltip.kind === 'masked'
      ? `masked_${tooltip.title}_${tooltip.points ?? 'np'}`
      : `tile_${tooltip.tileId || tooltip.name}_${tooltip.points ?? 'np'}`;

  return (
    <FloatingPopoverTooltip
      isVisible={true}
      identityKey={identityKey}
      tooltipRef={tooltipRef}
      initialPointerRef={initialPointerRef}
      onDismiss={onDismiss}
      className="board-tile-tooltip activity-tile-tooltip"
    >
      {({ reposition }) =>
        tooltip.kind === 'masked' ? (
          <>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <span
                className="sb-masked-emblem"
                style={{ width: '42px', height: '42px', flexShrink: 0 }}
                aria-hidden="true"
              >
                <Lock size={18} />
              </span>
              <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div className="board-tile-tooltip-header">
                  <span className="badge badge-locked" style={{ fontSize: '0.66rem', padding: '2px 7px' }}>
                    Locked Board
                  </span>
                  {tooltip.points !== null && (
                    <span className="board-tile-tooltip-points">{tooltip.points} pts</span>
                  )}
                </div>
                <div className="board-tile-tooltip-title">{tooltip.title}</div>
              </div>
            </div>
            <div className="board-tile-tooltip-body">
              <div className="board-tile-tooltip-meta">
                Tile details, ID, and icon stay hidden until your team unlocks this board.
              </div>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              {tooltip.stamp && <TileIdentityEmblem stamp={tooltip.stamp} size={44} />}
              <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {(tooltip.isBonusTile || tooltip.points !== null) && (
                  <div className="board-tile-tooltip-header">
                    {tooltip.isBonusTile && (
                      <span
                        className="badge"
                        style={{
                          fontSize: '0.66rem',
                          padding: '2px 6px',
                          backgroundColor: 'rgba(245, 158, 11, 0.2)',
                          color: '#fbbf24',
                        }}
                      >
                        Bonus
                      </span>
                    )}
                    {tooltip.points !== null && (
                      <span className="board-tile-tooltip-points">{tooltip.points} pts</span>
                    )}
                  </div>
                )}
                <div className="board-tile-tooltip-title">
                  {tooltip.tileId ? `${tooltip.tileId}: ${tooltip.name}` : tooltip.name}
                </div>
              </div>
            </div>
            {tooltip.description.trim().length > 0 && (
              <div className="board-tile-tooltip-body">
                <div className="board-tile-tooltip-desc">
                  <TileDescriptionMarkdown
                    content={tooltip.description}
                    variant="tooltip"
                    showImages
                    onImageLoad={reposition}
                  />
                </div>
              </div>
            )}
          </>
        )
      }
    </FloatingPopoverTooltip>
  );
};
