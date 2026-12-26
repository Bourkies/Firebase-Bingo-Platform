import React, { useState } from 'react';
import type { TileDefinition, TileProgressStatus, EventConfig } from '../../types';
import { generatePolygonPoints } from '../../utils/geometry';
import { resolveTileStyle } from '../../domain/tileStyle';
import { createLogger } from '../../utils/logger';

const log = createLogger('Board');

export type TileLabelMode = 'name' | 'id' | 'both' | 'none';

interface SvgTileProps {
  tile: TileDefinition;
  status: TileProgressStatus;
  eventConfig?: EventConfig | null;
  isSelected?: boolean;
  isPrereqHighlighted?: boolean;
  isCensored?: boolean;
  isEditable?: boolean;
  allowLockedClick?: boolean;
  labelDisplayMode?: TileLabelMode;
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
  labelDisplayMode,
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

  const strokeColor = isSelected
    ? '#38bdf8'
    : isPrereqHighlighted
      ? '#fbbf24'
      : isHovered
        ? resolved.hoverStrokeColor
        : resolved.strokeColor;

  const strokeWidth = isSelected
    ? Math.max(4, resolved.strokeWidth)
    : isPrereqHighlighted
      ? 4
      : isHovered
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
      : (eventConfig?.showTileNames ?? true)
        ? 'name'
        : 'none';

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
  const showPointsBadge = points > 0 && width >= 65 && height >= 55;
  const badgeW = Math.min(44, Math.max(30, width * 0.34));
  const badgeH = 18;
  const badgeX = isCompactShape ? (width - badgeW) / 2 : width - badgeW - 6;
  const badgeY = isCompactShape ? height * 0.72 : height - badgeH - 6;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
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
      onMouseEnter={(e) => {
        setIsHovered(true);
        onMouseEnter?.(e, tile);
      }}
      onMouseMove={(e) => {
        onMouseMove?.(e, tile);
      }}
      onMouseLeave={() => {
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

      {/* Tile Title / ID Text */}
      {showText && (
        <text
          x={width / 2}
          y={tile.iconUrl ? height * 0.72 : height / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fill={resolved.textColor}
          fontSize={Math.max(10, Math.min(20, width / (renderedLabel.length > 15 ? 14 : 10)))}
          fontWeight="600"
          style={{
            userSelect: 'none',
            pointerEvents: 'none',
            textShadow: '0 2px 4px rgba(0,0,0,0.85)',
          }}
        >
          {renderedLabel.length > 24 ? `${renderedLabel.substring(0, 22)}...` : renderedLabel}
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
