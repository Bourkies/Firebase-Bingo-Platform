import React, { useEffect, useId, useState } from 'react';
import {
  buildTeamIconGradient,
  getTeamIconSvgGradient,
  resolveTeamColors,
  resolveTeamImageStyle,
} from '@/domain/teamColors';
import type { TeamIconExpression, TeamImageCrop } from '@/types/team';
import {
  FACE_PRESET_SET,
  TEAM_ICON_CATEGORIES,
  TEAM_ICON_EXPRESSION_META,
  getTeamIconPresetMeta,
  renderMascotFace,
  renderTeamIconEmblem,
  type TeamIconCategory,
  type TeamIconPresetMeta,
} from './teamIconPresets';

export {
  TEAM_ICON_CATEGORIES,
  TEAM_ICON_EXPRESSION_META,
  getTeamIconPresetMeta,
  type TeamIconCategory,
  type TeamIconPresetMeta,
};

const PALETTE_INK_MAP: Record<string, string> = {
  '#ef4444': '#450a0a',
  '#f97316': '#431407',
  '#eab308': '#422006',
  '#84cc16': '#1a2e05',
  '#10b981': '#022c22',
  '#06b6d4': '#083344',
  '#3b82f6': '#172554',
  '#8b5cf6': '#2e1065',
  '#ec4899': '#500724',
  '#b45309': '#451a03',
  '#94a3b8': '#1e293b',
};

export function getMascotInkColor(primaryHex: string): string {
  const lower = primaryHex.trim().toLowerCase();
  if (PALETTE_INK_MAP[lower]) return PALETTE_INK_MAP[lower];
  const hex = lower.replace(/^#/, '');
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return lum > 0.35 ? '#0f172a' : '#f8fafc';
    }
  }
  return '#0f172a';
}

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

export interface TeamMascotSvgProps {
  primary: string;
  secondary?: string | null;
  expression?: TeamIconExpression | null;
  size?: number;
  title?: string;
}

export const TeamMascotSvg: React.FC<TeamMascotSvgProps> = ({
  primary,
  secondary,
  expression = 'classic',
  size = 24,
  title,
}) => {
  const gradId = useId().replace(/:/g, '');
  const trim = secondary || primary;
  const isSolid = primary.toLowerCase() === trim.toLowerCase();
  const ink = getMascotInkColor(primary);
  const accent = isSolid ? ink : trim;
  const safeExpression: TeamIconExpression = expression ?? 'classic';
  const isFace = FACE_PRESET_SET.has(safeExpression);
  const svgGrad = getTeamIconSvgGradient({ primary, secondary: trim, isSolid });

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      aria-label={title || undefined}
      style={{ flexShrink: 0, display: 'block' }}
    >
      {title && <title>{title}</title>}
      {!isSolid && (
        <defs>
          <linearGradient
            id={gradId}
            x1={svgGrad.x1}
            y1={svgGrad.y1}
            x2={svgGrad.x2}
            y2={svgGrad.y2}
          >
            {svgGrad.stops.map((stop, idx) => (
              <stop key={idx} offset={stop.offset} stopColor={stop.color} />
            ))}
          </linearGradient>
        </defs>
      )}
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="7"
        fill="var(--bg-surface-elevated)"
        stroke={isSolid ? primary : `url(#${gradId})`}
        strokeWidth="2.5"
      />
      {isFace ? (
        <>
          <circle cx="16" cy="16" r="8" fill={primary} opacity="0.94" />
          {renderMascotFace(safeExpression, ink, accent)}
        </>
      ) : (
        renderTeamIconEmblem(safeExpression, primary, trim, ink)
      )}
    </svg>
  );
};

interface TeamIconProps {
  team?: {
    name?: string;
    primaryColor?: string | null;
    secondaryColor?: string | null;
    color?: string | null;
    iconUrl?: string | null;
    iconExpression?: TeamIconExpression | null;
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
          background: buildTeamIconGradient(colors),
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
    <TeamMascotSvg
      primary={colors.primary}
      secondary={colors.secondary}
      expression={team?.iconExpression ?? 'classic'}
      size={size}
      title={team?.name}
    />
  );
};
