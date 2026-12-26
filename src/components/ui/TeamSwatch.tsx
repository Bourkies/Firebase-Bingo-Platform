import React, { useEffect, useState } from 'react';
import {
  buildTeamAccentGradient,
  resolveTeamColors,
  resolveTeamImageStyle,
} from '@/domain/teamColors';
import type { TeamImageCrop } from '@/types/team';

interface TeamColorSwatchProps {
  primary: string;
  secondary?: string | null;
  size?: number;
  title?: string;
  shape?: 'circle' | 'rounded';
}

export const TeamColorSwatch: React.FC<TeamColorSwatchProps> = ({
  primary,
  secondary,
  size = 14,
  title,
  shape = 'circle',
}) => {
  const trim = secondary || primary;
  const isSolid = primary.toLowerCase() === trim.toLowerCase();
  const radius = shape === 'circle' ? '50%' : '4px';

  return (
    <span
      title={title}
      aria-hidden="true"
      style={{
        display: 'inline-block',
        flexShrink: 0,
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: radius,
        background: isSolid
          ? primary
          : `linear-gradient(135deg, ${primary} 0%, ${primary} 50%, ${trim} 50%, ${trim} 100%)`,
        border: `1px solid ${isSolid ? 'rgba(255,255,255,0.28)' : trim}`,
        boxShadow: 'inset 0 0 0 1px rgba(15, 23, 42, 0.25)',
      }}
    />
  );
};

interface TeamIconProps {
  team?: {
    name?: string;
    primaryColor?: string | null;
    secondaryColor?: string | null;
    color?: string | null;
    iconUrl?: string | null;
    iconCrop?: TeamImageCrop | null;
  } | null;
  size?: number;
}

export const TeamIcon: React.FC<TeamIconProps> = ({ team, size = 22 }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const colors = resolveTeamColors(team);
  const iconUrl = team?.iconUrl?.trim() || null;

  useEffect(() => {
    setImgFailed(false);
  }, [iconUrl]);

  if (iconUrl && !imgFailed) {
    const outerRadius = size >= 28 ? '8px' : '6px';
    const innerRadius = size >= 28 ? '6px' : '4px';
    const imgStyle = resolveTeamImageStyle(team?.iconCrop);
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: `${size}px`,
          height: `${size}px`,
          padding: '2px',
          borderRadius: outerRadius,
          background: buildTeamAccentGradient(colors, '135deg'),
          flexShrink: 0,
          boxShadow: '0 0 0 1px rgba(15, 23, 42, 0.35)',
        }}
      >
        <span
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
            borderRadius: innerRadius,
            overflow: 'hidden',
            backgroundColor: 'var(--bg-surface-elevated)',
          }}
        >
          <img
            src={iconUrl}
            alt={team?.name ? `${team.name} icon` : 'Team icon'}
            onError={() => setImgFailed(true)}
            style={{
              width: '100%',
              height: '100%',
              display: 'block',
              ...imgStyle,
            }}
          />
        </span>
      </span>
    );
  }

  return (
    <TeamColorSwatch
      primary={colors.primary}
      secondary={colors.secondary}
      size={size}
      shape="circle"
      title={team?.name}
    />
  );
};
