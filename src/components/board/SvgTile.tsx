import React, { useState } from 'react';
import type {
  EventConfig,
  TileDefinition,
  TileLabelMode,
  TileProgressStatus,
} from '../../types';
import { generatePolygonPoints } from '../../utils/geometry';
import { resolveUseTilePoints } from '../../domain/conditions';
import { resolveTileStyle } from '../../domain/tileStyle';
import { createLogger } from '../../utils/logger';

const log = createLogger('Board');

export type { TileLabelMode };

export function resolveDefaultTileLabelMode(
  config?: Pick<EventConfig, 'defaultTileLabelMode' | 'showTileNames'> | null
): TileLabelMode {
  if (
    config?.defaultTileLabelMode === 'name' ||
    config?.defaultTileLabelMode === 'id' ||
    config?.defaultTileLabelMode === 'both' ||
    config?.defaultTileLabelMode === 'none'
  ) {
    return config.defaultTileLabelMode;
  }
  return (config?.showTileNames ?? true) ? 'name' : 'none';
}

export function resolveShowTilePointsBadge(
  config?: Pick<EventConfig, 'scoringMode' | 'useTilePoints' | 'showTilePointsBadge'> | null,
  override?: boolean | null
): boolean {
  if (!resolveUseTilePoints(config)) return false;
  if (override !== undefined && override !== null) return Boolean(override);
  return config?.showTilePointsBadge !== false;
}

export interface TileLabelLayout {
  fontSize: number;
  lines: string[];
  lineHeight: number;
}

function truncateWithEllipsis(line: string, maxChars: number): string {
  if (line.length <= maxChars) return line;
  if (maxChars <= 1) return line.slice(0, maxChars);
  return `${line.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * Computes virtual-space SVG font size and wrapped lines for a tile label.
 * When `fixedFontSize` is provided, every tile uses that exact uniform font size.
 */
export function computeTileLabelLayout(params: {
  text: string;
  width: number;
  height: number;
  isCompactShape: boolean;
  fixedFontSize?: number | null;
}): TileLabelLayout {
  const cleanText = params.text.trim();
  const width = Math.max(20, params.width);
  const height = Math.max(20, params.height);
  const usableW = width * (params.isCompactShape ? 0.72 : 0.86);
  const usableH = height * (params.isCompactShape ? 0.6 : 0.74);

  let fontSize: number;
  if (
    params.fixedFontSize !== undefined &&
    params.fixedFontSize !== null &&
    Number.isFinite(params.fixedFontSize) &&
    params.fixedFontSize >= 8
  ) {
    fontSize = Math.max(8, Math.min(120, Math.round(params.fixedFontSize)));
  } else if (cleanText.length <= 6) {
    fontSize = Math.max(12, Math.min(52, Math.round(Math.min(width * 0.24, height * 0.28))));
  } else {
    fontSize = Math.max(12, Math.min(34, Math.round(Math.min(width * 0.135, height * 0.17))));
  }

  const lineHeight = Math.round(fontSize * 1.18);
  const maxLines = Math.max(1, Math.min(3, Math.floor(usableH / Math.max(1, lineHeight))));
  const maxCharsPerLine = Math.max(4, Math.floor(usableW / (fontSize * 0.56)));

  if (!cleanText) {
    return { fontSize, lines: [], lineHeight };
  }

  const words = cleanText.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;

    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
      continue;
    }

    if (current) {
      if (lines.length === maxLines - 1) {
        const remaining = [current, word, ...words.slice(i + 1)].join(' ');
        lines.push(truncateWithEllipsis(remaining, maxCharsPerLine));
        return { fontSize, lines, lineHeight };
      }
      lines.push(current);
      current = '';
    }

    // Handle a single word longer than one line
    if (word.length > maxCharsPerLine) {
      if (lines.length === maxLines - 1) {
        const remaining = [word, ...words.slice(i + 1)].join(' ');
        lines.push(truncateWithEllipsis(remaining, maxCharsPerLine));
        return { fontSize, lines, lineHeight };
      }
      lines.push(truncateWithEllipsis(word, maxCharsPerLine));
    } else {
      current = word;
    }
  }

  if (current) {
    lines.push(truncateWithEllipsis(current, maxCharsPerLine));
  }

  return { fontSize, lines: lines.slice(0, maxLines), lineHeight };
}

interface SvgTileProps {
  tile: TileDefinition;
  status: TileProgressStatus;
  eventConfig?: EventConfig | null;
  isSelected?: boolean;
  isPrereqHighlighted?: boolean;
  isCensored?: boolean;
  isEditable?: boolean;
  allowLockedClick?: boolean;
  forceHover?: boolean;
  attentionPulseKey?: number;
  labelDisplayMode?: TileLabelMode;
  showPointsBadgeOverride?: boolean | null;
  onClick?: (tile: TileDefinition) => void;
  onMouseEnter?: (e: React.MouseEvent, tile: TileDefinition) => void;
  onMouseMove?: (e: React.MouseEvent, tile: TileDefinition) => void;
  onMouseLeave?: () => void;
  onDragStart?: (e: React.PointerEvent, tile: TileDefinition) => void;
  onResizeStart?: (e: React.PointerEvent, tile: TileDefinition) => void;
}

function getStampTranslate(
  stampPosition: string,
  width: number,
  height: number
): { cx: number; cy: number } {
  const pos = (stampPosition || 'center').toLowerCase().trim();
  const cx = pos.includes('left') ? width * 0.25 : pos.includes('right') ? width * 0.75 : width * 0.5;
  const cy = pos.includes('top') ? height * 0.25 : pos.includes('bottom') ? height * 0.75 : height * 0.5;
  return { cx, cy };
}

export const SvgTile: React.FC<SvgTileProps> = ({
  tile,
  status,
  eventConfig,
  isSelected = false,
  isPrereqHighlighted = false,
  isCensored = false,
  isEditable = false,
  allowLockedClick = false,
  forceHover = false,
  attentionPulseKey = 0,
  labelDisplayMode,
  showPointsBadgeOverride,
  onClick,
  onMouseEnter,
  onMouseMove,
  onMouseLeave,
  onDragStart,
  onResizeStart,
}) => {
  const { bounds, polygonPoints, rotation, name, points } = tile;
  const width = Math.max(20, bounds.width);
  const height = Math.max(20, bounds.height);
  const [isHovered, setIsHovered] = useState(false);

  const resolved = resolveTileStyle(tile, status, eventConfig);
  const effectiveShape = resolved.shape || tile.shape;
  const effectiveHover = forceHover || isHovered;

  const strokeColor = isSelected
    ? '#38bdf8'
    : isPrereqHighlighted
      ? '#fbbf24'
      : effectiveHover
        ? resolved.hoverStrokeColor
        : resolved.strokeColor;

  const strokeWidth = isSelected
    ? Math.max(4, resolved.strokeWidth)
    : isPrereqHighlighted
      ? 4
      : effectiveHover
        ? resolved.hoverStrokeWidth
        : resolved.strokeWidth;

  const filterId = isSelected
    ? 'url(#selected-glow)'
    : isPrereqHighlighted
      ? 'url(#prereq-glow)'
      : undefined;

  const polygonPointsStr = generatePolygonPoints(effectiveShape, width, height, polygonPoints);

  const effectiveMode: TileLabelMode =
    labelDisplayMode !== undefined
      ? labelDisplayMode
      : resolveDefaultTileLabelMode(eventConfig);

  let renderedLabel = '';
  if (isCensored) {
    renderedLabel = '???';
  } else if (effectiveMode === 'both') {
    renderedLabel = `${tile.id} - ${name || 'Unnamed'}`;
  } else if (effectiveMode === 'id') {
    renderedLabel = tile.id || String(tile.docId || '');
  } else if (effectiveMode === 'name') {
    renderedLabel = name || tile.id;
  }

  const showText = effectiveMode !== 'none' && renderedLabel.length > 0;
  const displayPoints = isCensored ? '?' : `${points} pts`;
  const stampAnchor = getStampTranslate(resolved.stampPosition, width, height);

  // Place points badge safely inside polygon geometry
  const isCompactShape = effectiveShape !== 'rectangle';
  const showPointsBadge =
    resolveShowTilePointsBadge(eventConfig, showPointsBadgeOverride) &&
    points > 0 &&
    width >= 65 &&
    height >= 55;
  const badgeW = Math.min(44, Math.max(30, width * 0.34));
  const badgeH = 18;
  const badgeX = isCompactShape ? (width - badgeW) / 2 : width - badgeW - 6;
  const badgeY = isCompactShape ? height * 0.72 : height - badgeH - 6;

  const labelLayout = showText
    ? computeTileLabelLayout({
        text: renderedLabel,
        width,
        height,
        isCompactShape,
        fixedFontSize: eventConfig?.tileLabelFontSize ?? null,
      })
    : null;
  const textCenterY = tile.iconUrl ? height * 0.72 : height / 2;
  const firstLineY = labelLayout
    ? textCenterY - ((labelLayout.lines.length - 1) * labelLayout.lineHeight) / 2
    : textCenterY;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isEditable) {
      setIsHovered(false);
    }
    log.trace(`Tile clicked: [${tile.id}] (${tile.name || 'Unnamed'}), status: ${status}`);
    onClick?.(tile);
  };

  return (
    <g
      transform={`translate(${bounds.x}, ${bounds.y}) rotate(${rotation}, ${width / 2}, ${height / 2})`}
      style={{
        cursor: isEditable
          ? 'move'
          : status === 'locked' && !allowLockedClick
            ? 'not-allowed'
            : 'pointer',
      }}
      onClick={handleClick}
      onPointerDown={(e) => {
        if (isEditable && onDragStart) {
          e.stopPropagation();
          onDragStart(e, tile);
        }
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === 'touch') return;
        setIsHovered(true);
        onMouseEnter?.(e, tile);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === 'touch') return;
        onMouseMove?.(e, tile);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'touch') return;
        setIsHovered(false);
        onMouseLeave?.();
      }}
    >
      {/* Shape Geometry */}
      {effectiveShape === 'rectangle' ? (
        <rect
          x={0}
          y={0}
          width={width}
          height={height}
          rx={8}
          fill={resolved.fillColor}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={isPrereqHighlighted ? '8 4' : undefined}
          filter={filterId}
        />
      ) : effectiveShape === 'circle' ? (
        <ellipse
          cx={width / 2}
          cy={height / 2}
          rx={width / 2}
          ry={height / 2}
          fill={resolved.fillColor}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={isPrereqHighlighted ? '8 4' : undefined}
          filter={filterId}
        />
      ) : (
        <polygon
          points={polygonPointsStr}
          fill={resolved.fillColor}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
          strokeDasharray={isPrereqHighlighted ? '8 4' : undefined}
          filter={filterId}
        />
      )}

      {/* Expanding Attention Pulse Ring (triggered by Needs Action alert jump) */}
      {attentionPulseKey > 0 && (
        <g
          key={attentionPulseKey}
          className="svg-tile-attention-pulse"
          style={{ pointerEvents: 'none' }}
          aria-hidden="true"
        >
          {([false, true] as const).map((delayed) => {
            const ringClass = `svg-tile-pulse-ring${delayed ? ' svg-tile-pulse-ring--delayed' : ''}`;
            const ringStroke =
              resolved.fillOpacity > 0.05
                ? resolved.rawFillColor || resolved.strokeColor
                : resolved.hoverStrokeColor || resolved.strokeColor || resolved.rawFillColor;
            if (effectiveShape === 'rectangle') {
              return (
                <rect
                  key={delayed ? 'd' : 'p'}
                  x={0}
                  y={0}
                  width={width}
                  height={height}
                  rx={8}
                  fill="none"
                  stroke={ringStroke}
                  strokeWidth={6}
                  className={ringClass}
                />
              );
            }
            if (effectiveShape === 'circle') {
              return (
                <ellipse
                  key={delayed ? 'd' : 'p'}
                  cx={width / 2}
                  cy={height / 2}
                  rx={width / 2}
                  ry={height / 2}
                  fill="none"
                  stroke={ringStroke}
                  strokeWidth={6}
                  className={ringClass}
                />
              );
            }
            return (
              <polygon
                key={delayed ? 'd' : 'p'}
                points={polygonPointsStr}
                fill="none"
                stroke={ringStroke}
                strokeWidth={6}
                strokeLinejoin="round"
                className={ringClass}
              />
            );
          })}
        </g>
      )}

      {/* Optional Tile Icon */}
      {tile.iconUrl && !isCensored && (
        <image
          href={tile.iconUrl}
          x={width * 0.25}
          y={height * 0.15}
          width={width * 0.5}
          height={height * 0.5}
          preserveAspectRatio="xMidYMid meet"
          opacity={status === 'locked' ? 0.4 : 0.9}
          style={{ pointerEvents: 'none' }}
        />
      )}

      {/* Level 1 / Level 3 Stamp Image */}
      {resolved.useStamp && resolved.stampImageUrl && !isCensored && (
        <g
          transform={`translate(${stampAnchor.cx}, ${stampAnchor.cy}) rotate(${resolved.stampRotation}) scale(${resolved.stampScale}) translate(${-width / 2}, ${-height / 2})`}
          style={{ pointerEvents: 'none' }}
        >
          <image
            href={resolved.stampImageUrl}
            x={0}
            y={0}
            width={width}
            height={height}
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      )}

      {/* Tile Title / ID Multi-line Text with High-Contrast Halo */}
      {labelLayout && labelLayout.lines.length > 0 && (
        <text
          x={width / 2}
          y={firstLineY}
          textAnchor="middle"
          dominantBaseline="central"
          fill={resolved.textColor}
          fontSize={labelLayout.fontSize}
          fontWeight="600"
          style={{
            userSelect: 'none',
            pointerEvents: 'none',
            paintOrder: 'stroke',
            stroke: 'rgba(2, 6, 23, 0.9)',
            strokeWidth: Math.max(2, Math.round(labelLayout.fontSize * 0.16)),
            strokeLinejoin: 'round',
          }}
        >
          {labelLayout.lines.map((line, idx) => (
            <tspan
              key={idx}
              x={width / 2}
              dy={idx === 0 ? 0 : labelLayout.lineHeight}
            >
              {line}
            </tspan>
          ))}
        </text>
      )}

      {/* Points Badge */}
      {showPointsBadge && (
        <g transform={`translate(${badgeX}, ${badgeY})`} style={{ pointerEvents: 'none' }}>
          <rect
            x={0}
            y={0}
            width={badgeW}
            height={badgeH}
            rx={4}
            fill="rgba(0, 0, 0, 0.72)"
            stroke={strokeColor}
            strokeWidth={1}
          />
          <text
            x={badgeW / 2}
            y={badgeH / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#f8fafc"
            fontSize={Math.min(11, Math.max(8, badgeW * 0.25))}
            fontWeight="bold"
          >
            {displayPoints}
          </text>
        </g>
      )}

      {/* Resize Handle in Board Designer Unlocked Mode */}
      {isEditable && isSelected && onResizeStart && (
        <g
          transform={`translate(${width - 24}, ${height - 24})`}
          style={{ cursor: 'nwse-resize' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            onResizeStart(e, tile);
          }}
        >
          <rect
            x={-5}
            y={-5}
            width={36}
            height={36}
            fill="transparent"
          />
          <rect
            x={0}
            y={0}
            width={26}
            height={26}
            rx={4}
            fill="#38bdf8"
            stroke="#0f172a"
            strokeWidth={2}
          />
        </g>
      )}
    </g>
  );
};
