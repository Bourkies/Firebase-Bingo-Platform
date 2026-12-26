import React, { useEffect, useState } from 'react';
import { normalizeTileIconStamp } from '../../utils/tileIconStamp';
import type { TileIconStamp } from '../../types';

export interface TileIdentityEmblemProps {
  stamp: TileIconStamp | null | undefined;
  size: number;
  className?: string;
}

/**
 * Renders a normalized multi-layer Tile Identity Emblem (1–6 layered items/bosses) at any size.
 * Returns `null` immediately when unset or empty so tiles without icons never render blank boxes.
 */
export const TileIdentityEmblem: React.FC<TileIdentityEmblemProps> = ({
  stamp,
  size,
  className,
}) => {
  const normalized = normalizeTileIconStamp(stamp);
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());

  const urlKey = normalized ? normalized.layers.map((l) => l.url).join('|') : '';
  useEffect(() => {
    setFailedUrls(new Set());
  }, [urlKey]);

  if (!normalized) return null;

  const visibleLayers = normalized.layers.filter((l) => !failedUrls.has(l.url));
  if (visibleLayers.length === 0) return null;

  const frameClass =
    normalized.frame === 'darkcircle'
      ? 'tile-identity-emblem--darkcircle'
      : normalized.frame === 'transparent'
        ? 'tile-identity-emblem--transparent'
        : 'tile-identity-emblem--badge';

  return (
    <span
      className={`tile-identity-emblem ${frameClass}${className ? ` ${className}` : ''}`}
      style={{ width: `${size}px`, height: `${size}px` }}
      aria-hidden="true"
    >
      {visibleLayers.map((layer, idx) => {
        const sizePct = Math.round(layer.scale * 100);
        return (
          <span
            key={`${layer.url}_${idx}`}
            className="tile-identity-emblem-layer"
            style={{
              width: `${sizePct}%`,
              height: `${sizePct}%`,
              left: `${layer.x}%`,
              top: `${layer.y}%`,
              opacity: layer.opacity ?? 1,
              transform: `translate(-50%, -50%) rotate(${layer.rotation}deg) scaleX(${layer.flipX ? -1 : 1})`,
              filter: normalized.shadow
                ? 'drop-shadow(0 2px 3px rgba(0, 0, 0, 0.55))'
                : undefined,
            }}
          >
            <img
              src={layer.url}
              alt=""
              loading="lazy"
              draggable={false}
              onError={() => {
                setFailedUrls((prev) => {
                  const next = new Set(prev);
                  next.add(layer.url);
                  return next;
                });
              }}
            />
          </span>
        );
      })}
    </span>
  );
};
