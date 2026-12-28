import React, { useEffect, useId, useState } from 'react';
import {
  buildTeamIconGradient,
  getTeamIconSvgGradient,
  resolveTeamColors,
  resolveTeamImageStyle,
} from '@/domain/teamColors';
import type { TeamIconExpression, TeamImageCrop } from '@/types/team';

export type TeamIconCategory = 'face' | 'shape' | 'rpg' | 'nature' | 'badge';

export const TEAM_ICON_CATEGORIES: ReadonlyArray<{
  id: TeamIconCategory;
  label: string;
}> = [
  { id: 'face', label: 'Faces' },
  { id: 'shape', label: 'Shapes' },
  { id: 'rpg', label: 'RPG & Combat' },
  { id: 'nature', label: 'Nature' },
  { id: 'badge', label: 'Badges' },
];

export interface TeamIconPresetMeta {
  id: TeamIconExpression;
  label: string;
  category: TeamIconCategory;
  keywords: readonly string[];
}

export const TEAM_ICON_EXPRESSION_META: ReadonlyArray<TeamIconPresetMeta> = [
  // Faces (8)
  { id: 'classic', label: 'Classic', category: 'face', keywords: ['smiley', 'simple', 'dots', 'mascot'] },
  { id: 'happy', label: 'Happy', category: 'face', keywords: ['smile', 'cheerful', 'friendly'] },
  { id: 'grin', label: 'Grin', category: 'face', keywords: ['laugh', 'big smile', 'teeth', 'hype'] },
  { id: 'wink', label: 'Wink', category: 'face', keywords: ['playful', 'cheeks', 'smirk'] },
  { id: 'cool', label: 'Cool', category: 'face', keywords: ['sunglasses', 'shades', 'chill'] },
  { id: 'determined', label: 'Focused', category: 'face', keywords: ['serious', 'angry', 'battle', 'lock in'] },
  { id: 'surprised', label: 'Surprised', category: 'face', keywords: ['shock', 'wow', 'pog'] },
  { id: 'sleepy', label: 'Chill', category: 'face', keywords: ['relaxed', 'calm', 'zen', 'afk'] },
  // Shapes (8)
  { id: 'star', label: 'Star', category: 'shape', keywords: ['rating', 'gold', 'spark'] },
  { id: 'diamond', label: 'Diamond', category: 'shape', keywords: ['rhombus', 'gem', 'crystal'] },
  { id: 'shield', label: 'Shield', category: 'shape', keywords: ['crest', 'guard', 'tank', 'defense'] },
  { id: 'crown', label: 'Crown', category: 'shape', keywords: ['king', 'queen', 'royal', 'winner'] },
  { id: 'heart', label: 'Heart', category: 'shape', keywords: ['hp', 'love', 'life', 'health'] },
  { id: 'bolt', label: 'Bolt', category: 'shape', keywords: ['lightning', 'thunder', 'flash', 'speed'] },
  { id: 'hexagon', label: 'Hex', category: 'shape', keywords: ['tile', 'polygon', 'grid'] },
  { id: 'triangle', label: 'Triangle', category: 'shape', keywords: ['delta', 'pyramid', 'peak'] },
  // RPG & Combat (10)
  { id: 'sword', label: 'Sword', category: 'rpg', keywords: ['blade', 'scimitar', 'melee', 'weapon'] },
  { id: 'swords', label: 'Swords', category: 'rpg', keywords: ['crossed', 'duel', 'pvp', 'combat', 'slayer'] },
  { id: 'axe', label: 'Axe', category: 'rpg', keywords: ['battleaxe', 'hatchet', 'woodcut', 'wc'] },
  { id: 'bow', label: 'Bow', category: 'rpg', keywords: ['ranged', 'arrow', 'archery', 'tbow'] },
  { id: 'staff', label: 'Staff', category: 'rpg', keywords: ['mage', 'magic', 'wizard', 'wand', 'orb'] },
  { id: 'helm', label: 'Helm', category: 'rpg', keywords: ['helmet', 'armor', 'knight', 'ironman'] },
  { id: 'skull', label: 'Skull', category: 'rpg', keywords: ['pk', 'wildy', 'death', 'boss', 'reaper'] },
  { id: 'potion', label: 'Potion', category: 'rpg', keywords: ['brew', 'herblore', 'flask', 'vial', 'elixir'] },
  { id: 'rune', label: 'Rune', category: 'rpg', keywords: ['runecraft', 'stone', 'tablet', 'essence'] },
  { id: 'dragon', label: 'Dragon', category: 'rpg', keywords: ['drake', 'wyrm', 'fang', 'vorkath', 'horn'] },
  // Nature & Elements (8)
  { id: 'flame', label: 'Flame', category: 'nature', keywords: ['fire', 'firemaking', 'inferno', 'blaze'] },
  { id: 'droplet', label: 'Droplet', category: 'nature', keywords: ['water', 'tear', 'rain', 'ocean'] },
  { id: 'leaf', label: 'Leaf', category: 'nature', keywords: ['farming', 'nature', 'herb', 'plant', 'forest'] },
  { id: 'moon', label: 'Moon', category: 'nature', keywords: ['night', 'crescent', 'astral', 'lunar'] },
  { id: 'sun', label: 'Sun', category: 'nature', keywords: ['day', 'solar', 'light', 'dawn'] },
  { id: 'snowflake', label: 'Snowflake', category: 'nature', keywords: ['ice', 'frost', 'winter', 'barrage'] },
  { id: 'paw', label: 'Paw', category: 'nature', keywords: ['pet', 'hunter', 'beast', 'dog', 'cat'] },
  { id: 'fish', label: 'Fish', category: 'nature', keywords: ['fishing', 'krillion', 'ocean', 'shark'] },
  // Badges & Icons (6)
  { id: 'trophy', label: 'Trophy', category: 'badge', keywords: ['cup', 'win', 'champion', 'award'] },
  { id: 'gem', label: 'Gem', category: 'badge', keywords: ['ruby', 'emerald', 'crafting', 'jewel'] },
  { id: 'dice', label: 'Dice', category: 'badge', keywords: ['rng', 'luck', 'roll', 'spoon', 'drop'] },
  { id: 'anchor', label: 'Anchor', category: 'badge', keywords: ['sailing', 'sea', 'ship', 'pirate'] },
  { id: 'compass', label: 'Compass', category: 'badge', keywords: ['explore', 'quest', 'map', 'north'] },
  { id: 'flag', label: 'Flag', category: 'badge', keywords: ['banner', 'clan', 'pennant', 'capture'] },
];

const TEAM_ICON_META_BY_ID = new Map<TeamIconExpression, TeamIconPresetMeta>(
  TEAM_ICON_EXPRESSION_META.map((m) => [m.id, m])
);

const FACE_PRESET_SET = new Set<TeamIconExpression>(
  TEAM_ICON_EXPRESSION_META.filter((m) => m.category === 'face').map((m) => m.id)
);

export function getTeamIconPresetMeta(
  expression: TeamIconExpression | null | undefined
): TeamIconPresetMeta {
  return (
    TEAM_ICON_META_BY_ID.get(expression ?? 'classic') ?? TEAM_ICON_EXPRESSION_META[0]
  );
}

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
            points="16,6.8 24.4,16 16,25.2 7.6,16"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polygon
            points="16,10.6 20.6,16 16,21.4 11.4,16"
            fill={accent}
            opacity="0.72"
          />
          <polygon points="16,10.6 20.6,16 16,16" fill="#ffffff" opacity="0.28" />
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
            opacity="0.82"
          />
          <path
            d="M12.2 14.5H19.8"
            stroke={accent}
            strokeWidth="1.7"
            strokeLinecap="round"
            opacity="0.82"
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
          <rect x="8.6" y="20.4" width="14.8" height="2.6" rx="1" fill={accent} opacity="0.88" />
          <circle cx="16" cy="9.2" r="1.4" fill={accent} />
        </>
      );
    case 'heart':
      return (
        <>
          <path
            d="M16 24C16 24 7.6 18.8 7.6 13.1C7.6 10.1 9.9 8.1 12.6 8.1C14.3 8.1 15.4 9 16 10.2C16.6 9 17.7 8.1 19.4 8.1C22.1 8.1 24.4 10.1 24.4 13.1C24.4 18.8 16 24 16 24Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M16 12.3C14.9 10.8 12.6 10.8 11.5 12.1C10.8 13 10.8 14.3 11.5 15.2"
            fill="none"
            stroke={accent}
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.78"
          />
        </>
      );
    case 'bolt':
      return (
        <>
          <polygon
            points="17.8,6.8 9.2,17.2 15.2,17.2 14.2,25.2 22.8,14.8 16.8,14.8"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <polyline
            points="17.1,9.7 13,15.4 16.6,15.4 15.8,21"
            fill="none"
            stroke={accent}
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.8"
          />
        </>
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
            strokeWidth="1.6"
            opacity="0.82"
          />
        </>
      );
    case 'sword':
      return (
        <>
          <polygon
            points="22.8,7.2 24.4,8.8 14.4,18.8 12.2,16.6"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path d="M10.4 14.8L17.2 21.6" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M13 19L8.6 23.4" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="8.2" cy="23.8" r="1.4" fill={primary} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'swords':
      return (
        <>
          <polygon
            points="22.6,7.4 24.2,9 12.6,20.6 11,19"
            fill={primary}
            stroke={ink}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <path d="M10 16.8L15.2 22" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M11.6 20.2L8.4 23.4" stroke={accent} strokeWidth="1.9" strokeLinecap="round" />
          <polygon
            points="9.4,7.4 7.8,9 19.4,20.6 21,19"
            fill={accent}
            stroke={ink}
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <path d="M22 16.8L16.8 22" stroke={primary} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M20.4 20.2L23.6 23.4" stroke={primary} strokeWidth="1.9" strokeLinecap="round" />
        </>
      );
    case 'axe':
      return (
        <>
          <path d="M10 23.5L20.5 11.5" stroke={accent} strokeWidth="2.6" strokeLinecap="round" />
          <path
            d="M15.8 7.8C19.6 6.8 23.6 9.5 23.6 13.8C23.6 16.5 22 18.7 19.8 19.8L17.2 15.8C18.6 15.2 19.2 14.1 19.2 12.9C19.2 11.2 17.8 10.3 15.8 10.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path
            d="M15.8 7.8L12.6 11.2L15.8 14.4"
            fill={primary}
            stroke={ink}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </>
      );
    case 'bow':
      return (
        <>
          <path
            d="M10.5 8.5C18.5 8.5 22.5 11.8 22.5 16C22.5 20.2 18.5 23.5 10.5 23.5"
            fill="none"
            stroke={primary}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <line x1="11.2" y1="9" x2="11.2" y2="23" stroke={accent} strokeWidth="1.2" />
          <line x1="7.8" y1="16" x2="23.4" y2="16" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          <polygon points="24.8,16 20.8,13.6 20.8,18.4" fill={primary} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'staff':
      return (
        <>
          <line x1="10.2" y1="24" x2="19.6" y2="12.2" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="20.4" cy="10.8" r="4.1" fill={primary} stroke={ink} strokeWidth="1.15" />
          <circle cx="19.2" cy="9.6" r="1.2" fill="#ffffff" opacity="0.5" />
          <path d="M16.2 13.8L18.4 16" stroke={primary} strokeWidth="1.7" strokeLinecap="round" />
        </>
      );
    case 'helm':
      return (
        <>
          <path
            d="M9.2 16.5C9.2 10.8 12.2 7.6 16 7.6C19.8 7.6 22.8 10.8 22.8 16.5V22.8H18.4V17.4H13.6V22.8H9.2V16.5Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M16 7.6V14.2" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M11.6 14.5H20.4" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </>
      );
    case 'skull':
      return (
        <>
          <path
            d="M16 7.4C11.4 7.4 8.6 10.5 8.6 14.6C8.6 17.3 9.9 19.3 11.8 20.3V23.4H20.2V20.3C22.1 19.3 23.4 17.3 23.4 14.6C23.4 10.5 20.6 7.4 16 7.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <circle cx="13.2" cy="14.9" r="2.1" fill={accent} />
          <circle cx="18.8" cy="14.9" r="2.1" fill={accent} />
          <path d="M14.2 21.4V23.2M17.8 21.4V23.2" stroke={ink} strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 'potion':
      return (
        <>
          <rect x="13.4" y="7.2" width="5.2" height="3.2" rx="1" fill={accent} stroke={ink} strokeWidth="1" />
          <path
            d="M13.8 10.4H18.2V13.4L22.6 20.4C23.5 21.9 22.4 23.8 20.6 23.8H11.4C9.6 23.8 8.5 21.9 9.4 20.4L13.8 13.4V10.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path
            d="M11.6 18.8H20.4L21.5 20.6C22 21.5 21.4 22.6 20.3 22.6H11.7C10.6 22.6 10 21.5 10.5 20.6L11.6 18.8Z"
            fill={accent}
            opacity="0.88"
          />
        </>
      );
    case 'rune':
      return (
        <>
          <path
            d="M9.6 13.4C9.6 9.8 12.4 7.6 16 7.6C19.6 7.6 22.4 9.8 22.4 13.4L23 20.6C23 22.4 21.2 24 19 24H13C10.8 24 9 22.4 9 20.6L9.6 13.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M16 10.6L20 15.8L16 20.8L12 15.8Z"
            fill={accent}
            opacity="0.9"
          />
        </>
      );
    case 'dragon':
      return (
        <>
          <path
            d="M9.5 11.2L11.5 7.4L14.8 10.2H17.2L20.5 7.4L22.5 11.2L24 16.5L19.6 23.6H12.4L8 16.5L9.5 11.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <polygon points="11.4,15.2 14.4,14.2 14,16.8" fill={accent} />
          <polygon points="20.6,15.2 17.6,14.2 18,16.8" fill={accent} />
          <path d="M14.2 20.6H17.8" stroke={ink} strokeWidth="1.35" strokeLinecap="round" />
        </>
      );
    case 'flame':
      return (
        <>
          <path
            d="M16.6 6.8C16.6 6.8 23 11.4 23 17.4C23 21.6 19.9 24.4 16 24.4C12.1 24.4 9 21.6 9 17.4C9 14.5 10.4 12.2 11.8 10.8C11.8 12.8 12.8 13.8 12.8 13.8C12.8 10.4 16.6 6.8 16.6 6.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path
            d="M16 14.6C16 14.6 19 16.8 19 19.6C19 21.5 17.7 22.8 16 22.8C14.3 22.8 13 21.5 13 19.6C13 17.6 16 14.6 16 14.6Z"
            fill={accent}
            opacity="0.92"
          />
        </>
      );
    case 'droplet':
      return (
        <>
          <path
            d="M16 7.2C16 7.2 23 14.5 23 18.6C23 22.2 19.9 24.6 16 24.6C12.1 24.6 9 22.2 9 18.6C9 14.5 16 7.2 16 7.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M13 19C13 20.7 14.3 22 16 22"
            fill="none"
            stroke={accent}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </>
      );
    case 'leaf':
      return (
        <>
          <path
            d="M23.5 8.5C15.5 8.5 9.2 12.5 8.8 20.5C8.8 20.5 16.8 23.2 22.2 17.8C24.2 15.8 24.2 11.8 23.5 8.5Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path d="M8.6 23.4C11.4 18.8 15.8 14.8 21.4 11.2" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
        </>
      );
    case 'moon':
      return (
        <>
          <path
            d="M20.8 19.8C15.6 19.8 12.2 16.4 12.2 11.2C12.2 9.8 12.5 8.5 13.1 7.4C9.8 8.6 7.8 11.8 7.8 15.5C7.8 20.4 11.6 24.2 16.5 24.2C20.2 24.2 23.4 22.2 24.6 18.9C23.5 19.5 22.2 19.8 20.8 19.8Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <polygon points="21,8.6 21.9,10.7 24,11.2 22.3,12.6 22.7,14.7 21,13.6 19.3,14.7 19.7,12.6 18,11.2 20.1,10.7" fill={accent} />
        </>
      );
    case 'sun':
      return (
        <>
          <g stroke={accent} strokeWidth="2" strokeLinecap="round">
            <line x1="16" y1="6.4" x2="16" y2="8.8" />
            <line x1="16" y1="23.2" x2="16" y2="25.6" />
            <line x1="6.4" y1="16" x2="8.8" y2="16" />
            <line x1="23.2" y1="16" x2="25.6" y2="16" />
            <line x1="9.2" y1="9.2" x2="10.9" y2="10.9" />
            <line x1="21.1" y1="21.1" x2="22.8" y2="22.8" />
            <line x1="22.8" y1="9.2" x2="21.1" y2="10.9" />
            <line x1="10.9" y1="21.1" x2="9.2" y2="22.8" />
          </g>
          <circle cx="16" cy="16" r="5" fill={primary} stroke={ink} strokeWidth="1.2" />
        </>
      );
    case 'snowflake':
      return (
        <>
          <g stroke={primary} strokeWidth="2" strokeLinecap="round">
            <line x1="16" y1="6.8" x2="16" y2="25.2" />
            <line x1="8" y1="11.4" x2="24" y2="20.6" />
            <line x1="24" y1="11.4" x2="8" y2="20.6" />
          </g>
          <circle cx="16" cy="16" r="3" fill={accent} stroke={ink} strokeWidth="1" />
        </>
      );
    case 'paw':
      return (
        <>
          <circle cx="10.2" cy="13.2" r="2.2" fill={accent} stroke={ink} strokeWidth="0.9" />
          <circle cx="14" cy="9.6" r="2.2" fill={accent} stroke={ink} strokeWidth="0.9" />
          <circle cx="18.6" cy="9.6" r="2.2" fill={accent} stroke={ink} strokeWidth="0.9" />
          <circle cx="22.2" cy="13.2" r="2.2" fill={accent} stroke={ink} strokeWidth="0.9" />
          <path
            d="M16 14.2C12.8 14.2 10.6 16.8 10.6 19.6C10.6 22 12.2 23.8 14.2 23.8C15 23.8 15.6 23.4 16 23.4C16.4 23.4 17 23.8 17.8 23.8C19.8 23.8 21.4 22 21.4 19.6C21.4 16.8 19.2 14.2 16 14.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
          />
        </>
      );
    case 'fish':
      return (
        <>
          <polygon points="11.2,16 6.8,11.6 6.8,20.4" fill={accent} stroke={ink} strokeWidth="1" strokeLinejoin="round" />
          <ellipse cx="17.8" cy="16" rx="7.2" ry="5" fill={primary} stroke={ink} strokeWidth="1.15" />
          <circle cx="21.4" cy="14.7" r="1.1" fill={ink} />
          <path d="M16.4 13.4C15 14.8 15 17.2 16.4 18.6" fill="none" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
        </>
      );
    case 'trophy':
      return (
        <>
          <path
            d="M10.4 8.2H21.6V14C21.6 17.4 19.1 19.6 16 19.6C12.9 19.6 10.4 17.4 10.4 14V8.2Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
          />
          <path d="M10.4 10H8C8 13.2 9.4 14.8 10.8 15" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M21.6 10H24C24 13.2 22.6 14.8 21.2 15" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          <rect x="14.4" y="19.4" width="3.2" height="3.2" fill={accent} />
          <rect x="11.4" y="22.2" width="9.2" height="2.4" rx="1" fill={accent} stroke={ink} strokeWidth="0.9" />
        </>
      );
    case 'gem':
      return (
        <>
          <polygon
            points="11.6,8.6 20.4,8.6 24.6,14 16,24.4 7.4,14"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <polygon points="11.6,8.6 20.4,8.6 16,14" fill={accent} opacity="0.82" />
          <line x1="7.8" y1="14" x2="24.2" y2="14" stroke={ink} strokeWidth="0.9" opacity="0.55" />
          <line x1="16" y1="14" x2="16" y2="23.8" stroke={accent} strokeWidth="1.3" opacity="0.85" />
        </>
      );
    case 'dice':
      return (
        <>
          <rect
            x="8"
            y="8"
            width="16"
            height="16"
            rx="3.4"
            fill={primary}
            stroke={ink}
            strokeWidth="1.2"
          />
          <circle cx="12.2" cy="12.2" r="1.45" fill={accent} />
          <circle cx="19.8" cy="12.2" r="1.45" fill={accent} />
          <circle cx="16" cy="16" r="1.45" fill={accent} />
          <circle cx="12.2" cy="19.8" r="1.45" fill={accent} />
          <circle cx="19.8" cy="19.8" r="1.45" fill={accent} />
        </>
      );
    case 'anchor':
      return (
        <>
          <circle cx="16" cy="9.4" r="2.2" fill="none" stroke={accent} strokeWidth="1.9" />
          <line x1="16" y1="11.6" x2="16" y2="24" stroke={primary} strokeWidth="2.3" strokeLinecap="round" />
          <line x1="11.2" y1="14.2" x2="20.8" y2="14.2" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <path
            d="M9.4 18.6C9.4 22.1 12.2 24.2 16 24.2C19.8 24.2 22.6 22.1 22.6 18.6"
            fill="none"
            stroke={primary}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </>
      );
    case 'compass':
      return (
        <>
          <circle cx="16" cy="16" r="8.4" fill={primary} stroke={ink} strokeWidth="1.2" />
          <circle cx="16" cy="16" r="6.2" fill="var(--bg-surface-elevated)" opacity="0.28" />
          <polygon points="16,9.4 18.4,16 16,17.2 13.6,16" fill={accent} />
          <polygon points="16,22.6 18.4,16 16,14.8 13.6,16" fill={ink} opacity="0.65" />
        </>
      );
    case 'flag':
      return (
        <>
          <line x1="10.2" y1="7.4" x2="10.2" y2="24.6" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M11 8.4H23.2L19.8 13.4L23.2 18.4H11V8.4Z"
            fill={primary}
            stroke={ink}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <rect x="11" y="12.2" width="8.6" height="2.4" fill={accent} opacity="0.72" />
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
            points="16,13 20.4,20.8 11.6,20.8"
            fill={accent}
            opacity="0.78"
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
          {renderMascotFace(safeExpression, ink)}
        </>
      ) : (
        renderShapeEmblem(safeExpression, primary, trim, ink)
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
