import React, { useEffect, useState } from 'react';
import { getPlayerAvatarColor } from '../../utils/activityTime';

export interface PlayerAvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  className?: string;
}

/**
 * Unified circular player avatar that renders a Discord photo when available
 * and seamlessly falls back to a deterministic colored initial dot if missing
 * or if the CDN image fails to load.
 */
export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  name,
  avatarUrl,
  size = 24,
  className,
}) => {
  const trimmedUrl = avatarUrl?.trim() || '';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [trimmedUrl]);

  const dimStyle: React.CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
  };

  if (trimmedUrl && !imgFailed) {
    return (
      <img
        src={trimmedUrl}
        alt=""
        onError={() => setImgFailed(true)}
        className={
          className
            ? `player-avatar player-avatar--img ${className}`
            : 'player-avatar player-avatar--img'
        }
        style={dimStyle}
      />
    );
  }

  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  const fontSize = Math.max(9, Math.round(size * 0.44));

  return (
    <span
      aria-hidden="true"
      className={
        className
          ? `player-avatar player-avatar--dot ${className}`
          : 'player-avatar player-avatar--dot'
      }
      style={{
        ...dimStyle,
        fontSize: `${fontSize}px`,
        backgroundColor: getPlayerAvatarColor(name),
      }}
    >
      {initial}
    </span>
  );
};
