import React from 'react';
import { PlayerAvatar } from '../ui/PlayerAvatar';
import { FloatingPopoverTooltip } from '../ui/FloatingPopoverTooltip';
import type { ActivityContributorPlayer } from './ActivityContributorsRow';

export interface ActivityContributorsTooltipProps {
  players: ActivityContributorPlayer[] | null;
  tooltipRef: React.MutableRefObject<HTMLDivElement | null>;
  initialPointerRef: React.MutableRefObject<{ x: number; y: number }>;
  onDismiss: () => void;
}

/**
 * Floating popover listing all contributors when an Activity Feed row collapses
 * into the overlapping avatar stack pill.
 */
export const ActivityContributorsTooltip: React.FC<ActivityContributorsTooltipProps> = ({
  players,
  tooltipRef,
  initialPointerRef,
  onDismiss,
}) => {
  if (!players || players.length === 0) return null;

  return (
    <FloatingPopoverTooltip
      isVisible={true}
      identityKey={players.map((p) => p.name).join('|')}
      tooltipRef={tooltipRef}
      initialPointerRef={initialPointerRef}
      onDismiss={onDismiss}
      className="board-tile-tooltip scoreboard-activity-contrib-tooltip"
    >
      <div className="scoreboard-activity-contrib-pop-title">
        <span>Contributors</span>
        <span>{players.length}</span>
      </div>
      <div className="scoreboard-activity-contrib-pop-list">
        {players.map((p, idx) => (
          <div key={`${p.name}_${idx}`} className="scoreboard-activity-contrib-pop-row">
            <PlayerAvatar
              name={p.name}
              avatarUrl={p.avatarUrl}
              size={18}
              className={p.avatarUrl ? 'scoreboard-activity-av-img' : 'scoreboard-activity-av-dot'}
            />
            <span>{p.name}</span>
          </div>
        ))}
      </div>
    </FloatingPopoverTooltip>
  );
};
