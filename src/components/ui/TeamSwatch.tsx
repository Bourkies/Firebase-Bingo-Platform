import React, { useEffect, useId, useState } from 'react';
import {
  buildTeamIconGradient,
  getTeamIconSvgGradient,
  resolveTeamColors,
  resolveTeamImageStyle,
} from '@/domain/teamColors';
import type { TeamIconExpression, TeamImageCrop } from '@/types/team';

export const TEAM_ICON_EXPRESSION_META: ReadonlyArray<{
  id: TeamIconExpression;
  label: string;
  category: 'face' | 'shape';
}> = [
  // Faces
  { id: 'classic', label: 'Classic', category: 'face' },
  { id: 'happy', label: 'Happy', category: 'face' },
  { id: 'grin', label: 'Grin', category: 'face' },
  { id: 'wink', label: 'Wink', category: 'face' },
  { id: 'cool', label: 'Cool', category: 'face' },
  { id: 'determined', label: 'Focused', category: 'face' },
  { id: 'surprised', label: 'Surprised', category: 'face' },
  { id: 'sleepy', label: 'Chill', category: 'face' },
  // Basic Shapes
  { id: 'star', label: 'Star', category: 'shape' },
  { id: 'diamond', label: 'Diamond', category: 'shape' },
  { id: 'shield', label: 'Shield', category: 'shape' },
  { id: 'crown', label: 'Crown', category: 'shape' },
  { id: 'heart', label: 'Heart', category: 'shape' },
  { id: 'bolt', label: 'Bolt', category: 'shape' },
  { id: 'hexagon', label: 'Hex', category: 'shape' },
  { id: 'triangle', label: 'Triangle', category: 'shape' },
];

const SHAPE_PRESET_SET = new Set<TeamIconExpression>(
  TEAM_ICON_EXPRESSION_META.filter((m) => m.category === 'shape').map((m) => m.id)
);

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

function renderShapeEmblem(
  shape: TeamIconExpression,
  primary: string,
  secondary: string,
  ink: string
): React.ReactNode {
  const isSolid = primary.toLowerCase() === secondary.toLowerCase();
  const accent = isSolid ? ink : secondary;

  switch (shape) {
    case 'star':
      return (
        <>
          <polygon
            points="16,7.2 18.6,12.6 24.5,13.4 20.2,17.5 21.3,23.3 16,20.5 10.7,23.3 11.8,17.5 7.5,13.4 13.4,12.6"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="15.8" r="1.8" fill={accent} opacity="0.65" />
        </>
      );
    case 'diamond':
      return (
        <>
          <polygon
            points="16,7 24.2,16 16,25 7.8,16"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon points="16,10.8 20.2,16 16,21.2 11.8,16" fill="#ffffff" opacity="0.22" />
        </>
      );
    case 'shield':
      return (
        <>
          <path
            d="M16 7.4L23.2 10.2V15.5C23.2 20.1 19.9 23.1 16 24.8C12.1 23.1 8.8 20.1 8.8 15.5V10.2L16 7.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M16 10.6V21.5"
            stroke={accent}
            strokeWidth="1.7"
            strokeLinecap="round"
            opacity="0.7"
          />
          <path
            d="M12.2 14.5H19.8"
            stroke={accent}
            strokeWidth="1.7"
            strokeLinecap="round"
            opacity="0.7"
          />
        </>
      );
    case 'crown':
      return (
        <>
          <path
            d="M8.5 22L7.5 11.8L12.4 15.5L16 9.5L19.6 15.5L24.5 11.8L23.5 22H8.5Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="8.6" y="20.4" width="14.8" height="2.6" rx="1" fill={accent} opacity="0.85" />
        </>
      );
    case 'heart':
      return (
        <>
          <path
            d="M16 23.8C16 23.8 7.8 18.8 7.8 13.1C7.8 10.2 10 8.2 12.6 8.2C14.3 8.2 15.4 9.1 16 10.3C16.6 9.1 17.7 8.2 19.4 8.2C22 8.2 24.2 10.2 24.2 13.1C24.2 18.8 16 23.8 16 23.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="12.2" cy="12.1" r="1.4" fill="#ffffff" opacity="0.35" />
        </>
      );
    case 'bolt':
      return (
        <polygon
          points="17.8,6.8 9.2,17.2 15.2,17.2 14.2,25.2 22.8,14.8 16.8,14.8"
          fill={primary}
          stroke={ink}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      );
    case 'hexagon':
      return (
        <>
          <polygon
            points="16,7.4 23.6,11.7 23.6,20.3 16,24.6 8.4,20.3 8.4,11.7"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon
            points="16,11.3 20.1,13.6 20.1,18.4 16,20.7 11.9,18.4 11.9,13.6"
            fill="none"
            stroke={accent}
            strokeWidth="1.5"
            opacity="0.7"
          />
        </>
      );
    case 'triangle':
    default:
      return (
        <>
          <polygon
            points="16,7.8 24.4,22.8 7.6,22.8"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon
            points="16,13.2 20.1,20.5 11.9,20.5"
            fill="#ffffff"
            opacity="0.22"
          />
        </>
      );
  }
}

function renderMascotFace(expression: TeamIconExpression, ink: string): React.ReactNode {
  switch (expression) {
    case 'happy':
      return (
        <>
          <circle cx="13.2" cy="14.2" r="1.35" fill={ink} />
          <circle cx="18.8" cy="14.2" r="1.35" fill={ink} />
          <path
            d="M12.6 17.6c.9 1.65 2.15 2.4 3.4 2.4s2.5-.75 3.4-2.4"
            fill="none"
            stroke={ink}
            strokeWidth="1.55"
            strokeLinecap="round"
          />
        </>
      );
    case 'grin':
      return (
        <>
          <circle cx="13.2" cy="13.8" r="1.3" fill={ink} />
          <circle cx="18.8" cy="13.8" r="1.3" fill={ink} />
          <path d="M11.9 17h8.2c-.3 2.55-1.95 4.1-4.1 4.1s-3.8-1.55-4.1-4.1Z" fill={ink} />
          <path d="M13 17.9h6" stroke="#ffffff" strokeWidth="1.15" strokeLinecap="round" opacity="0.88" />
        </>
      );
    case 'wink':
      return (
        <>
          <circle cx="13.1" cy="14.2" r="1.35" fill={ink} />
          <path
            d="M17.3 14.3c.6-.95 1.9-.95 2.6 0"
            fill="none"
            stroke={ink}
            strokeWidth="1.55"
            strokeLinecap="round"
          />
          <path
            d="M12.8 17.7c.95 1.55 2.1 2.25 3.3 2.25s2.25-.65 3.1-1.95"
            fill="none"
            stroke={ink}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      );
    case 'cool':
      return (
        <>
          <rect x="10.1" y="12.2" width="5.2" height="3.6" rx="1.2" fill={ink} />
          <rect x="16.7" y="12.2" width="5.2" height="3.6" rx="1.2" fill={ink} />
          <path d="M15.1 13.7h1.8" stroke={ink} strokeWidth="1.4" />
          <path d="M11.3 13.4l1.5-.2" stroke="#ffffff" strokeWidth="0.8" strokeLinecap="round" opacity="0.45" />
          <path d="M17.9 13.4l1.5-.2" stroke="#ffffff" strokeWidth="0.8" strokeLinecap="round" opacity="0.45" />
          <path
            d="M13.2 18.6c1.25.85 3.15.85 5.2-.45"
            fill="none"
            stroke={ink}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      );
    case 'determined':
      return (
        <>
          <path d="M11.4 12.6l3.3 1.2" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
          <path d="M20.6 12.6l-3.3 1.2" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="13.3" cy="15.1" r="1.25" fill={ink} />
          <circle cx="18.7" cy="15.1" r="1.25" fill={ink} />
          <path d="M13.3 18.9h5.4" stroke={ink} strokeWidth="1.55" strokeLinecap="round" />
        </>
      );
    case 'surprised':
      return (
        <>
          <circle cx="13.1" cy="13.7" r="1.65" fill={ink} />
          <circle cx="18.9" cy="13.7" r="1.65" fill={ink} />
          <circle cx="13.5" cy="13.2" r="0.45" fill="#ffffff" opacity="0.7" />
          <circle cx="19.3" cy="13.2" r="0.45" fill="#ffffff" opacity="0.7" />
          <ellipse cx="16" cy="18.6" rx="1.65" ry="2.05" fill={ink} />
        </>
      );
    case 'sleepy':
      return (
        <>
          <path
            d="M11.7 14.5c.75.85 2.05.85 2.8 0"
            fill="none"
            stroke={ink}
            strokeWidth="1.45"
            strokeLinecap="round"
          />
          <path
            d="M17.5 14.5c.75.85 2.05.85 2.8 0"
            fill="none"
            stroke={ink}
            strokeWidth="1.45"
            strokeLinecap="round"
          />
          <path
            d="M13.6 18.3c.7.6 1.65.8 2.4.8s1.7-.2 2.4-.8"
            fill="none"
            stroke={ink}
            strokeWidth="1.45"
            strokeLinecap="round"
          />
        </>
      );
    case 'classic':
    default:
      return (
        <>
          <circle cx="13.5" cy="14.5" r="1.45" fill={ink} />
          <circle cx="18.5" cy="14.5" r="1.45" fill={ink} />
        </>
      );
  }
}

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
  const safeExpression: TeamIconExpression = expression ?? 'classic';
  const isShape = SHAPE_PRESET_SET.has(safeExpression);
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
      {isShape ? (
        renderShapeEmblem(safeExpression, primary, trim, ink)
      ) : (
        <>
          <circle cx="16" cy="16" r="8" fill={primary} opacity="0.94" />
          {renderMascotFace(safeExpression, ink)}
        </>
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
