import React, { useCallback, useEffect, useLayoutEffect } from 'react';
import { computeTooltipCoords } from '../board/BoardTileTooltip';
import { TeamIcon } from '../ui/TeamSwatch';
import type { TeamScorecard } from '../../domain/scoring';

function supportsNativePopover(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    Object.hasOwn(HTMLElement.prototype, 'popover')
  );
}

export interface TeamHoverTooltipProps {
  scorecard: TeamScorecard | null;
  hidePoints: boolean;
  isSpoilerRestricted: boolean;
  tooltipRef: React.MutableRefObject<HTMLDivElement | null>;
  initialPointerRef: React.MutableRefObject<{ x: number; y: number }>;
  onDismiss: () => void;
}

export const TeamHoverTooltip: React.FC<TeamHoverTooltipProps> = ({
  scorecard,
  hidePoints,
  isSpoilerRestricted,
  tooltipRef,
  initialPointerRef,
  onDismiss,
}) => {
  const isVisible = Boolean(scorecard);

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
  }, [tooltipRef, initialPointerRef]);

  useLayoutEffect(() => {
    const el = tooltipRef.current;
    if (!isVisible || !el) return;

    const hasPopover = supportsNativePopover();
    if (hasPopover) {
      el.setAttribute('popover', 'manual');
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover();
        }
      } catch {
        // Ignore if top-layer promotion is unavailable
      }
    }

    reposition();

    return () => {
      if (hasPopover) {
        try {
          if (el.matches(':popover-open')) {
            el.hidePopover();
          }
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, [isVisible, scorecard?.teamId, reposition, tooltipRef]);

  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible, onDismiss]);

  if (!scorecard) return null;

  const captainText =
    scorecard.captains.length > 0
      ? scorecard.captains.map((c) => c.displayName).join(', ')
      : 'Unassigned';

  const votedMvpText = scorecard.votedMvps.map((m) => m.displayName).join(', ');
  const pointsMvpText =
    scorecard.pointsMvpLeaders.length > 0
      ? `${scorecard.pointsMvpLeaders.map((l) => l.name).join(', ')} (${scorecard.pointsMvpLeaders[0].value.toFixed(1)} pts)`
      : null;
  const tilesMvpText =
    scorecard.tilesMvpLeaders.length > 0
      ? `${scorecard.tilesMvpLeaders.map((l) => l.name).join(', ')} (${scorecard.tilesMvpLeaders[0].value})`
      : null;

  const isSolid =
    scorecard.teamColor.toLowerCase() === scorecard.teamSecondaryColor.toLowerCase();

  return (
    <div
      ref={tooltipRef}
      role="tooltip"
      className="board-tile-tooltip team-hover-tooltip"
      style={{
        borderTop: `3px solid ${scorecard.teamColor}`,
        backgroundImage: isSolid
          ? undefined
          : `linear-gradient(90deg, ${scorecard.teamColor} 0%, ${scorecard.teamColor} 50%, ${scorecard.teamSecondaryColor} 50%, ${scorecard.teamSecondaryColor} 100%)`,
        backgroundSize: isSolid ? undefined : '100% 3px',
        backgroundRepeat: isSolid ? undefined : 'no-repeat',
        borderTopWidth: isSolid ? '3px' : '0px',
        paddingTop: isSolid ? '10px' : '13px',
      }}
    >
      <div className="team-hover-tooltip-header">
        <TeamIcon
          team={{
            name: scorecard.teamName,
            primaryColor: scorecard.teamColor,
            secondaryColor: scorecard.teamSecondaryColor,
            iconUrl: scorecard.teamIconUrl,
            iconCrop: scorecard.teamIconCrop,
          }}
          size={22}
        />
        <strong style={{ color: 'var(--text-primary)', fontSize: '0.9rem' }}>
          {scorecard.teamName}
        </strong>
      </div>

      <div className="team-hover-tooltip-rows">
        <div className="team-hover-tooltip-row">
          <span className="team-hover-tooltip-label">Captain</span>
          <span className="team-hover-tooltip-val">{captainText}</span>
        </div>

        {scorecard.votedMvps.length > 0 && (
          <div className="team-hover-tooltip-row">
            <span className="team-hover-tooltip-label" style={{ color: '#fbbf24' }}>
              Voted MVP
            </span>
            <span className="team-hover-tooltip-val">{votedMvpText}</span>
          </div>
        )}

        {!isSpoilerRestricted && !hidePoints && pointsMvpText && (
          <div className="team-hover-tooltip-row">
            <span className="team-hover-tooltip-label">Most Points</span>
            <span className="team-hover-tooltip-val">{pointsMvpText}</span>
          </div>
        )}

        {!isSpoilerRestricted && tilesMvpText && (
          <div className="team-hover-tooltip-row">
            <span className="team-hover-tooltip-label">Most Tiles</span>
            <span className="team-hover-tooltip-val">{tilesMvpText}</span>
          </div>
        )}
      </div>

      <div className="board-tile-tooltip-hint">Click for full team scorecard</div>
    </div>
  );
};
