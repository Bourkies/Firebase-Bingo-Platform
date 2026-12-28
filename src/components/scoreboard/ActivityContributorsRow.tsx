import React, { useLayoutEffect, useRef, useState } from 'react';
import { getPlayerAvatarColor } from '../../utils/activityTime';

export interface ActivityContributorPlayer {
  name: string;
  avatarUrl: string | null;
}

export interface ActivityContributorsRowProps {
  players: ActivityContributorPlayer[];
  onShowPopover: (players: ActivityContributorPlayer[], anchorRect: DOMRect) => void;
  onHidePopover: () => void;
}

function renderAvatar(player: ActivityContributorPlayer, sizePx: 16 | 18) {
  if (player.avatarUrl) {
    return (
      <img
        src={player.avatarUrl}
        alt=""
        className="scoreboard-activity-av-img"
        style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="scoreboard-activity-av-dot"
      style={{
        width: `${sizePx}px`,
        height: `${sizePx}px`,
        backgroundColor: getPlayerAvatarColor(player.name),
      }}
    >
      {(player.name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * Displays Activity Feed contributors as individual rounded pills when every name fits
 * on one line, and dynamically collapses to an overlapping avatar stack pill (`N members`)
 * with hover/focus/click popover when horizontal space is tight.
 */
export const ActivityContributorsRow: React.FC<ActivityContributorsRowProps> = ({
  players,
  onShowPopover,
  onHidePopover,
}) => {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const probeRef = useRef<HTMLDivElement | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);

  const playerCount = players.length;

  useLayoutEffect(() => {
    if (playerCount <= 1) {
      setIsCollapsed(false);
      return;
    }

    const measure = () => {
      const zone = zoneRef.current;
      const probe = probeRef.current;
      if (!zone || !probe) return;
      setIsCollapsed(probe.scrollWidth > zone.clientWidth + 1);
    };

    measure();

    const zone = zoneRef.current;
    if (!zone || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(zone);
    return () => observer.disconnect();
  }, [playerCount, players]);

  if (playerCount === 0) return null;

  if (playerCount === 1) {
    const p = players[0];
    return (
      <div className="scoreboard-activity-contrib-zone">
        <span className="scoreboard-activity-contrib-pill" title={p.name}>
          {renderAvatar(p, 16)}
          <span className="scoreboard-activity-contrib-pill-name">{p.name}</span>
        </span>
      </div>
    );
  }

  return (
    <div ref={zoneRef} className="scoreboard-activity-contrib-zone">
      {/* Hidden single-line measurement probe containing every individual pill */}
      <div ref={probeRef} aria-hidden="true" className="scoreboard-activity-contrib-probe">
        {players.map((p, idx) => (
          <span key={`probe_${p.name}_${idx}`} className="scoreboard-activity-contrib-pill">
            {renderAvatar(p, 16)}
            <span className="scoreboard-activity-contrib-pill-name">{p.name}</span>
          </span>
        ))}
      </div>

      {!isCollapsed ? (
        <div className="scoreboard-activity-contrib-inline">
          {players.map((p, idx) => (
            <span
              key={`${p.name}_${idx}`}
              className="scoreboard-activity-contrib-pill"
              title={p.name}
            >
              {renderAvatar(p, 16)}
              <span className="scoreboard-activity-contrib-pill-name">{p.name}</span>
            </span>
          ))}
        </div>
      ) : (
        <button
          type="button"
          className="scoreboard-activity-stack-pill"
          aria-label={`${playerCount} members: ${players.map((p) => p.name).join(', ')}`}
          onMouseEnter={(e) => onShowPopover(players, e.currentTarget.getBoundingClientRect())}
          onFocus={(e) => onShowPopover(players, e.currentTarget.getBoundingClientRect())}
          onClick={(e) => {
            e.stopPropagation();
            onShowPopover(players, e.currentTarget.getBoundingClientRect());
          }}
          onMouseLeave={onHidePopover}
          onBlur={onHidePopover}
        >
          <span className="scoreboard-activity-avatar-stack">
            {players.slice(0, 5).map((p, idx) => (
              <React.Fragment key={`stk_${p.name}_${idx}`}>
                {renderAvatar(p, 18)}
              </React.Fragment>
            ))}
          </span>
          <span className="scoreboard-activity-stack-count">{playerCount} members</span>
        </button>
      )}
    </div>
  );
};
