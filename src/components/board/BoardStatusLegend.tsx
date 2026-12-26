import React from 'react';
import {
  CANONICAL_TILE_STATUSES,
  TILE_STATUS_META,
  getConfigDefaultShape,
  resolveTileStyle,
} from '../../domain/tileStyle';
import { generatePolygonPoints } from '../../utils/geometry';
import type { EventConfig, TileDefinition } from '../../types';

interface BoardStatusLegendProps {
  config: EventConfig;
}

const SWATCH_W = 92;
const SWATCH_H = 76;

export const BoardStatusLegend: React.FC<BoardStatusLegendProps> = ({ config }) => {
  const defaultShape = getConfigDefaultShape(config) ?? 'hexagon';

  return (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
        Legend:
      </span>
      {CANONICAL_TILE_STATUSES.map((status) => {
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

        return (
          <div
            key={status}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span
              style={{
                width: '30px',
                height: '26px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '5px',
                backgroundColor: 'rgba(15, 23, 42, 0.65)',
                border: '1px solid var(--border-subtle)',
                flexShrink: 0,
              }}
            >
              <svg width="26" height="22" viewBox="0 0 100 84" aria-hidden="true">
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
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              {TILE_STATUS_META[status].shortLabel}
            </span>
          </div>
        );
      })}
    </div>
  );
};
