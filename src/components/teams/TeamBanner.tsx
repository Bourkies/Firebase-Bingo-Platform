import React, { useEffect, useRef, useState } from 'react';
import {
  buildTeamFrameStyle,
  hasIndependentWideCrop,
  resolveTeamImageStyle,
  type ResolvedTeamColors,
} from '@/domain/teamColors';
import type { TeamImageCrop } from '@/types/team';

export interface TeamBannerProps {
  bannerUrl: string | null | undefined;
  bannerCrop?: TeamImageCrop | null;
  teamName: string;
  colors: Pick<ResolvedTeamColors, 'primary' | 'secondary' | 'isSolid'>;
  variant: 'board' | 'scorecard';
  children?: React.ReactNode;
  className?: string;
}

/**
 * Responsive team banner (`3.6:1` narrow phone → `5.2:1` scorecard → `6.8:1` wide desktop)
 * driven by container-query `cqi` scaling (with `vw` fallback in `src/index.css`).
 * Only attaches a `ResizeObserver` when the team defines independent `wideX`/`wideY` focal coordinates.
 */
export const TeamBanner: React.FC<TeamBannerProps> = ({
  bannerUrl,
  bannerCrop,
  teamName,
  colors,
  variant,
  children,
  className,
}) => {
  const trimmedUrl = bannerUrl?.trim() || '';
  const [imgFailed, setImgFailed] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const hasWideCrop = hasIndependentWideCrop(bannerCrop);
  const [measuredWidth, setMeasuredWidth] = useState<number | undefined>(undefined);

  useEffect(() => {
    setImgFailed(false);
  }, [trimmedUrl]);

  useEffect(() => {
    if (!hasWideCrop || !trimmedUrl || imgFailed) {
      setMeasuredWidth(undefined);
      return;
    }

    const node = frameRef.current;
    if (!node) return;

    const updateWidth = () => {
      const next = Math.round(node.clientWidth);
      if (next > 0) {
        setMeasuredWidth((prev) => (prev === next ? prev : next));
      }
    };

    updateWidth();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }

    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasWideCrop, trimmedUrl, imgFailed]);

  if (!trimmedUrl || imgFailed) return null;

  const isBoard = variant === 'board';
  const imgStyle = resolveTeamImageStyle(bannerCrop, hasWideCrop ? measuredWidth : undefined);

  return (
    <div
      className={
        className
          ? `team-banner-shell ${className}`
          : 'team-banner-shell'
      }
    >
      <div
        ref={frameRef}
        className={`team-banner-frame ta-frame ta-frame--banner ${isBoard ? 'team-banner-frame--board' : 'team-banner-frame--scorecard'}`}
        style={buildTeamFrameStyle(colors) as React.CSSProperties}
      >
        <div className="team-banner-media">
          <img
            src={trimmedUrl}
            alt={`${teamName} banner`}
            onError={() => setImgFailed(true)}
            className="team-banner-img"
            style={imgStyle}
          />

          {isBoard ? (
            <div className="team-banner-overlay">{children}</div>
          ) : (
            <div
              aria-hidden="true"
              className="team-banner-scrim"
            />
          )}
        </div>
      </div>
    </div>
  );
};
