import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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

export interface TooltipCoords {
  left: number;
  top: number;
}

const TOOLTIP_OFFSET = 16;
const VIEWPORT_PADDING = 12;

/**
 * Computes fixed viewport coordinates next to the pointer, flipping left/up near edges
 * and clamping within viewport padding so the tooltip never clips off-screen.
 */
export function computeTooltipCoords(
  clientX: number,
  clientY: number,
  tipWidth: number,
  tipHeight: number,
  viewportWidth: number,
  viewportHeight: number
): TooltipCoords {
  let left = clientX + TOOLTIP_OFFSET;
  let top = clientY + TOOLTIP_OFFSET;

  if (left + tipWidth > viewportWidth - VIEWPORT_PADDING) {
    left = clientX - tipWidth - TOOLTIP_OFFSET;
  }
  if (top + tipHeight > viewportHeight - VIEWPORT_PADDING) {
    top = clientY - tipHeight - TOOLTIP_OFFSET;
  }

  const maxLeft = Math.max(VIEWPORT_PADDING, viewportWidth - tipWidth - VIEWPORT_PADDING);
  const maxTop = Math.max(VIEWPORT_PADDING, viewportHeight - tipHeight - VIEWPORT_PADDING);

  left = Math.min(maxLeft, Math.max(VIEWPORT_PADDING, left));
  top = Math.min(maxTop, Math.max(VIEWPORT_PADDING, top));

  return { left, top };
}

function supportsNativePopover(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    Object.hasOwn(HTMLElement.prototype, 'popover')
  );
}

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

  const reposition = useCallback(() => {
    const el = tooltipRef.current;
    if (!el) return;
    const pointer = initialPointerRef.current;
    const coords = computeTooltipCoords(
      pointer.x,
      pointer.y,
      el.offsetWidth,
      el.offsetHeight,
      window.innerWidth,
      window.innerHeight
    );
    el.style.left = `${coords.left}px`;
    el.style.top = `${coords.top}px`;

    const bodyEl = bodyRef.current;
    if (bodyEl) {
      setIsOverflowing(bodyEl.scrollHeight > bodyEl.clientHeight + 2);
    } else {
      setIsOverflowing(false);
    }
  }, [tooltipRef, initialPointerRef]);

  useLayoutEffect(() => {
    const el = tooltipRef.current;
    if (!isVisible || !el) {
      setIsOverflowing(false);
      return;
    }

    const hasPopover = supportsNativePopover();
    if (hasPopover) {
      el.setAttribute('popover', 'manual');
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover();
        }
      } catch {
        // Ignore if top-layer promotion is unavailable in this environment
      }
    }

    reposition();

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => reposition())
        : null;
    observer?.observe(el);

    return () => {
      observer?.disconnect();
      if (hasPopover) {
        try {
          if (el.matches(':popover-open')) {
            el.hidePopover();
          }
        } catch {
          // Ignore teardown errors when element is already detached
        }
      }
    };
  }, [isVisible, tile?.id, showImages, reposition, tooltipRef]);

  useEffect(() => {
    if (!isVisible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, onDismiss]);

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
    <div
      ref={tooltipRef}
      role="tooltip"
      className={`board-tile-tooltip${hasInlineImages ? ' board-tile-tooltip--has-image' : ''}`}
    >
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
    </div>
  );
};
