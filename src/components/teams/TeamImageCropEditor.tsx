import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Move, RotateCcw, ZoomIn } from 'lucide-react';
import {
  DEFAULT_TEAM_IMAGE_CROP,
  getTeamImageResolutionHint,
  resolveTeamImageCrop,
  resolveTeamImageStyle,
  type ResolvedTeamColors,
} from '@/domain/teamColors';
import type { TeamImageCrop } from '@/types/team';
import { TeamIcon } from '@/components/ui/TeamSwatch';

interface TeamImageCropEditorProps {
  kind: 'icon' | 'banner';
  imageUrl: string;
  teamName?: string;
  crop: TeamImageCrop;
  colors: ResolvedTeamColors;
  disabled: boolean;
  onChange: (next: TeamImageCrop) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Interactive drag-to-reposition + zoom framing preview for Team Icon and Team Banner URLs.
 * Shows loaded pixel dimensions and soft non-blocking resolution hints.
 */
export const TeamImageCropEditor: React.FC<TeamImageCropEditorProps> = ({
  kind,
  imageUrl,
  teamName,
  crop,
  colors,
  disabled,
  onChange,
}) => {
  const trimmedUrl = imageUrl.trim();
  const [imgFailed, setImgFailed] = useState(false);
  const [naturalDims, setNaturalDims] = useState<{ width: number; height: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originCrop: TeamImageCrop;
  } | null>(null);

  useEffect(() => {
    setImgFailed(false);
    setNaturalDims(null);
  }, [trimmedUrl]);

  if (!trimmedUrl) return null;

  const resolvedCrop = resolveTeamImageCrop(crop);
  const isDefaultCrop =
    resolvedCrop.x === DEFAULT_TEAM_IMAGE_CROP.x &&
    resolvedCrop.y === DEFAULT_TEAM_IMAGE_CROP.y &&
    resolvedCrop.zoom === DEFAULT_TEAM_IMAGE_CROP.zoom;

  const resolutionHint = naturalDims
    ? getTeamImageResolutionHint(kind, naturalDims.width, naturalDims.height)
    : null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || imgFailed) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originCrop: resolvedCrop,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failures
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const frame = frameRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !frame) return;

    const rect = frame.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    // Inversely scale sensitivity by zoom so panning feels natural at higher zoom levels
    const sensitivity = 100 / Math.max(1, drag.originCrop.zoom);
    const deltaX = ((e.clientX - drag.startX) / width) * sensitivity;
    const deltaY = ((e.clientY - drag.startY) / height) * sensitivity;

    onChange({
      x: round1(clamp(drag.originCrop.x - deltaX, 0, 100)),
      y: round1(clamp(drag.originCrop.y - deltaY, 0, 100)),
      zoom: drag.originCrop.zoom,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      setIsDragging(false);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore pointer release errors
    }
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalDims({ width: img.naturalWidth, height: img.naturalHeight });
    }
  };

  const handleReset = () => {
    onChange({ ...DEFAULT_TEAM_IMAGE_CROP });
  };

  if (imgFailed) {
    return (
      <div
        style={{
          fontSize: '0.74rem',
          color: 'var(--warning)',
          marginTop: '6px',
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
        }}
      >
        <ImageIcon size={12} />
        <span>
          Could not load {kind} preview from this URL. Double-check it is a direct image link.
        </span>
      </div>
    );
  }

  const isBanner = kind === 'banner';
  const imgStyle = resolveTeamImageStyle(resolvedCrop);

  return (
    <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div
          ref={frameRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          title={disabled ? undefined : 'Drag to reposition image'}
          style={{
            position: 'relative',
            overflow: 'hidden',
            borderRadius: '8px',
            border: `2px solid ${colors.primary}`,
            boxShadow: colors.isSolid ? undefined : `0 0 0 1.5px ${colors.secondary}`,
            backgroundColor: 'var(--bg-surface-elevated)',
            touchAction: disabled ? 'auto' : 'none',
            cursor: disabled ? 'default' : isDragging ? 'grabbing' : 'grab',
            userSelect: 'none',
            ...(isBanner
              ? { width: '100%', height: '120px' }
              : { width: '84px', height: '84px', flexShrink: 0 }),
          }}
        >
          <img
            src={trimmedUrl}
            alt={isBanner ? 'Team banner framing preview' : 'Team icon framing preview'}
            draggable={false}
            onLoad={handleImageLoad}
            onError={() => setImgFailed(true)}
            style={{
              width: '100%',
              height: '100%',
              display: 'block',
              pointerEvents: 'none',
              ...imgStyle,
            }}
          />

          {isBanner && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(to top, rgba(15, 23, 42, 0.8) 0%, rgba(15, 23, 42, 0.08) 65%)',
                display: 'flex',
                alignItems: 'flex-end',
                padding: '8px 10px',
                pointerEvents: 'none',
              }}
            >
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f8fafc' }}>
                {teamName || 'Team Name'}
              </span>
            </div>
          )}

          {!disabled && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: '6px',
                right: '6px',
                padding: '2px 6px',
                borderRadius: '999px',
                backgroundColor: 'rgba(15, 23, 42, 0.72)',
                color: '#f8fafc',
                fontSize: '0.66rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
                pointerEvents: 'none',
              }}
            >
              <Move size={10} />
              <span>Drag</span>
            </span>
          )}
        </div>

        {!isBanner && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Badge preview</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TeamIcon
                team={{
                  name: teamName,
                  primaryColor: colors.primary,
                  secondaryColor: colors.secondary,
                  iconUrl: trimmedUrl,
                  iconCrop: resolvedCrop,
                }}
                size={28}
              />
              <TeamIcon
                team={{
                  name: teamName,
                  primaryColor: colors.primary,
                  secondaryColor: colors.secondary,
                  iconUrl: trimmedUrl,
                  iconCrop: resolvedCrop,
                }}
                size={20}
              />
            </div>
          </div>
        )}
      </div>

      {/* Controls row: zoom slider + reset + dimensions */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          flexWrap: 'wrap',
          fontSize: '0.75rem',
        }}
      >
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            color: 'var(--text-secondary)',
            flex: '1 1 170px',
            maxWidth: '260px',
          }}
        >
          <ZoomIn size={13} />
          <span>Zoom</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            disabled={disabled}
            value={resolvedCrop.zoom}
            onChange={(e) =>
              onChange({
                x: resolvedCrop.x,
                y: resolvedCrop.y,
                zoom: Math.round(Number(e.target.value) * 100) / 100,
              })
            }
            style={{ flex: 1, minWidth: '80px', accentColor: colors.primary }}
          />
          <span style={{ fontVariantNumeric: 'tabular-nums', minWidth: '2.8em', textAlign: 'right' }}>
            {resolvedCrop.zoom.toFixed(1)}x
          </span>
        </label>

        <button
          type="button"
          className="btn btn-secondary"
          disabled={disabled || isDefaultCrop}
          onClick={handleReset}
          style={{ padding: '3px 8px', fontSize: '0.72rem' }}
        >
          <RotateCcw size={12} />
          <span>Reset Framing</span>
        </button>

        {naturalDims && (
          <span
            className="badge"
            style={{
              fontSize: '0.68rem',
              padding: '2px 7px',
              backgroundColor: 'var(--bg-surface-elevated)',
              color: 'var(--text-secondary)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {naturalDims.width} × {naturalDims.height}px
          </span>
        )}
      </div>

      {resolutionHint && (
        <div style={{ fontSize: '0.72rem', color: 'var(--warning)' }}>{resolutionHint}</div>
      )}
    </div>
  );
};
