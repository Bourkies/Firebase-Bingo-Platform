import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FloatingPopoverTooltip } from '../ui/FloatingPopoverTooltip';
import { TILE_STATUS_META } from '../../domain/tileStyle';
import { parseTileMarkdown } from '../../utils/tileMarkdown';
import { resolveTileIdentityStamp } from '../../utils/tileIconStamp';
import { TileDescriptionMarkdown } from './TileDescriptionMarkdown';
import { TileIdentityEmblem } from './TileIdentityEmblem';
import type {
  TileDefinition,
  TileProgressState,
  TileProgressStatus,
} from '../../types';

interface BoardTileTooltipProps {
  tile: TileDefinition | null;
  status: TileProgressStatus | null;
  tileState?: TileProgressState | null;
  completedByNames?: string[];
  isCensored: boolean;
  hidePoints: boolean;
  showImages?: boolean;
  showAdminFeedback?: boolean;
  tooltipRef: React.MutableRefObject<HTMLDivElement | null>;
  initialPointerRef: React.MutableRefObject<{ x: number; y: number }>;
  onDismiss: () => void;
}

export const BoardTileTooltip: React.FC<BoardTileTooltipProps> = ({
  tile,
  status,
  tileState,
  completedByNames,
  isCensored,
  hidePoints,
  showImages = true,
  showAdminFeedback = false,
  tooltipRef,
  initialPointerRef,
  onDismiss,
}) => {
  const isVisible = Boolean(tile && status);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  const parsed = useMemo(
    () => parseTileMarkdown(tile?.description || ''),
    [tile?.description]
  );

  const checkOverflow = useCallback(() => {
    const bodyEl = bodyRef.current;
    if (bodyEl) {
      setIsOverflowing(bodyEl.scrollHeight > bodyEl.clientHeight + 2);
    } else {
      setIsOverflowing(false);
    }
  }, []);

  useEffect(() => {
    if (!isVisible) {
      setIsOverflowing(false);
    }
  }, [isVisible]);

  if (!tile || !status) {
    return null;
  }

  const meta = TILE_STATUS_META[status];
  const players = completedByNames?.length ? completedByNames : tileState?.players || [];
  const hasInlineImages = !isCensored && parsed.hasImages && showImages;
  const tileStamp = !isCensored ? resolveTileIdentityStamp(tile) : null;

  let footerHint: string | null = null;
  if (!isCensored) {
    if (isOverflowing && parsed.hasLinks && parsed.hasImages) {
      footerHint = 'Click tile for full description, links & zoomable images';
    } else if (isOverflowing) {
      footerHint = 'Click tile to view full details';
    } else if (parsed.hasLinks && parsed.hasImages) {
      footerHint = 'Click tile to open links & zoom images';
    } else if (parsed.hasLinks) {
      footerHint = 'Click tile to open links';
    } else if (parsed.hasImages) {
      footerHint = showImages
        ? 'Click tile to zoom image'
        : 'Click tile to view attached image';
    }
  }

  return (
    <FloatingPopoverTooltip
      isVisible={isVisible}
      identityKey={`${tile.id}_${showImages ? 1 : 0}`}
      tooltipRef={tooltipRef}
      initialPointerRef={initialPointerRef}
      onDismiss={onDismiss}
      onReposition={checkOverflow}
      className={`board-tile-tooltip${hasInlineImages ? ' board-tile-tooltip--has-image' : ''}`}
    >
      {({ reposition }) => (
        <>
          {tileStamp ? (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', flexShrink: 0 }}>
              <TileIdentityEmblem stamp={tileStamp} size={44} />
              <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div className="board-tile-tooltip-header">
                  <span className={`badge ${meta.badgeClass}`} style={{ fontSize: '0.68rem', padding: '2px 7px' }}>
                    {meta.shortLabel}
                  </span>
                  {tile.isBonusTile && (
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
                  {!hidePoints && (
                    <span className="board-tile-tooltip-points">{tile.points} pts</span>
                  )}
                </div>
                <div className="board-tile-tooltip-title">{`${tile.id}: ${tile.name}`}</div>
              </div>
            </div>
          ) : (
            <>
              <div className="board-tile-tooltip-header">
                <span className={`badge ${meta.badgeClass}`} style={{ fontSize: '0.68rem', padding: '2px 7px' }}>
                  {meta.shortLabel}
                </span>
                {!isCensored && tile.isBonusTile && (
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
                {!isCensored && !hidePoints && (
                  <span className="board-tile-tooltip-points">{tile.points} pts</span>
                )}
              </div>

              <div className="board-tile-tooltip-title">
                {isCensored ? 'Censored Tile' : `${tile.id}: ${tile.name}`}
              </div>
            </>
          )}

          <div ref={bodyRef} className="board-tile-tooltip-body">
            {!isCensored && parsed.blocks.length > 0 && (
              <div className="board-tile-tooltip-desc">
                <TileDescriptionMarkdown
                  content={tile.description}
                  variant="tooltip"
                  showImages={showImages}
                  onImageLoad={reposition}
                />
              </div>
            )}

            {!isCensored && showAdminFeedback && status === 'needs_action' && tileState?.adminFeedback && (
              <div className="board-tile-tooltip-feedback">
                <strong>Feedback:</strong> {tileState.adminFeedback}
              </div>
            )}

            {!isCensored && status === 'locked' && (
              <div className="board-tile-tooltip-meta">
                Locked — complete prerequisites to unlock
              </div>
            )}

            {!isCensored &&
              (status === 'verified' || status === 'submitted') &&
              players.length > 0 && (
                <div className="board-tile-tooltip-meta">
                  Completed by: {players.join(', ')}
                </div>
              )}
          </div>

          {footerHint && <div className="board-tile-tooltip-hint">{footerHint}</div>}
        </>
      )}
    </FloatingPopoverTooltip>
  );
};
