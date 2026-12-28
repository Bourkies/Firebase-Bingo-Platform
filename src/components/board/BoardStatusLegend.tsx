import React from 'react';
import {
  BOARD_FILTER_STATUS_ORDER,
  CANONICAL_TILE_STATUSES,
  TILE_STATUS_META,
  getConfigDefaultShape,
  resolveTileStyle,
  type CanonicalTileStatus,
} from '../../domain/tileStyle';
import { generatePolygonPoints } from '../../utils/geometry';
import type { EventConfig, TileDefinition } from '../../types';

const SWATCH_W = 92;
const SWATCH_H = 76;

export interface TileStatusSwatchProps {
  status: CanonicalTileStatus;
  config: EventConfig;
  size?: 'sm' | 'md';
}

export const TileStatusSwatch: React.FC<TileStatusSwatchProps> = ({
  status,
  config,
  size = 'md',
}) => {
  const defaultShape = getConfigDefaultShape(config) ?? 'hexagon';
  const stubTile: TileDefinition = {
    id: `legend_${status}`,
    docId: `legend_${status}`,
    name: TILE_STATUS_META[status].shortLabel,
    description: '',
    points: 0,
    shape: defaultShape,
    polygonPoints: [],
    bounds: { x: 0, y: 0, width: SWATCH_W, height: SWATCH_H },
    rotation: 0,
    prerequisites: [],
    overrides: null,
    iconUrl: null,
    wikiUrl: null,
    tier: null,
    category: null,
    isCensored: false,
    customStyles: null,
  };

  const resolved = resolveTileStyle(stubTile, status, config);
  const effectiveShape = resolved.shape || defaultShape;
  const strokeWidth = Math.max(3, Math.min(8, (resolved.strokeWidth || 1.5) * 2.5));
  const polygonPointsStr = generatePolygonPoints(effectiveShape, SWATCH_W, SWATCH_H);

  const boxW = size === 'sm' ? 20 : 30;
  const boxH = size === 'sm' ? 18 : 26;
  const svgW = size === 'sm' ? 18 : 26;
  const svgH = size === 'sm' ? 15 : 22;

  return (
    <span
      aria-hidden="true"
      style={{
        width: `${boxW}px`,
        height: `${boxH}px`,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: size === 'sm' ? '4px' : '5px',
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        border: '1px solid var(--border-subtle)',
        flexShrink: 0,
      }}
    >
      <svg width={svgW} height={svgH} viewBox="0 0 100 84">
        <g transform="translate(4, 4)">
          {effectiveShape === 'rectangle' ? (
            <rect
              x={0}
              y={0}
              width={SWATCH_W}
              height={SWATCH_H}
              rx={10}
              fill={resolved.fillColor}
              stroke={resolved.strokeColor}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
          ) : effectiveShape === 'circle' ? (
            <ellipse
              cx={SWATCH_W / 2}
              cy={SWATCH_H / 2}
              rx={SWATCH_W / 2}
              ry={SWATCH_H / 2}
              fill={resolved.fillColor}
              stroke={resolved.strokeColor}
              strokeWidth={strokeWidth}
            />
          ) : (
            <polygon
              points={polygonPointsStr}
              fill={resolved.fillColor}
              stroke={resolved.strokeColor}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
            />
          )}

          {resolved.useStamp && resolved.stampImageUrl && (
            <g
              transform={`translate(${SWATCH_W / 2}, ${SWATCH_H / 2}) rotate(${resolved.stampRotation}) scale(${resolved.stampScale}) translate(${-SWATCH_W / 2}, ${-SWATCH_H / 2})`}
            >
              <image
                href={resolved.stampImageUrl}
                x={0}
                y={0}
                width={SWATCH_W}
                height={SWATCH_H}
                preserveAspectRatio="xMidYMid meet"
              />
            </g>
          )}
        </g>
      </svg>
    </span>
  );
};

interface BoardStatusLegendProps {
  config: EventConfig;
  activeFilter?: string;
  onSelectFilter?: (filterId: string) => void;
  countsByStatus?: Partial<Record<CanonicalTileStatus, number>>;
  totalCount?: number;
  highlightNeedsAction?: boolean;
}

export const BoardStatusLegend: React.FC<BoardStatusLegendProps> = ({
  config,
  activeFilter,
  onSelectFilter,
  countsByStatus,
  totalCount,
  highlightNeedsAction = false,
}) => {
  if (onSelectFilter) {
    return (
      <div
        role="group"
        aria-label="Filter tiles by status"
        style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}
      >
        <button
          type="button"
          className={`board-legend-pill${activeFilter === 'all' ? ' is-active' : ''}`}
          aria-pressed={activeFilter === 'all'}
          onClick={() => onSelectFilter('all')}
        >
          <span>All</span>
          {typeof totalCount === 'number' && (
            <span className="board-legend-pill-count">{totalCount}</span>
          )}
        </button>

        {BOARD_FILTER_STATUS_ORDER.map((status) => {
          const count = countsByStatus?.[status] ?? 0;
          const isActive = activeFilter === status;
          const isAlert =
            highlightNeedsAction && status === 'needs_action' && count > 0 && !isActive;

          return (
            <button
              key={status}
              type="button"
              className={`board-legend-pill${isActive ? ' is-active' : ''}${isAlert ? ' is-alert' : ''}`}
              aria-pressed={isActive}
              onClick={() => onSelectFilter(status)}
            >
              <TileStatusSwatch status={status} config={config} size="sm" />
              <span>{TILE_STATUS_META[status].shortLabel}</span>
              <span className="board-legend-pill-count">{count}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
        Legend:
      </span>
      {CANONICAL_TILE_STATUSES.map((status) => (
        <div
          key={status}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <TileStatusSwatch status={status} config={config} size="md" />
          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            {TILE_STATUS_META[status].shortLabel}
          </span>
        </div>
      ))}
    </div>
  );
};
