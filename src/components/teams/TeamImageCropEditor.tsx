import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Move, RotateCcw, ZoomIn } from 'lucide-react';
import {
  DEFAULT_TEAM_IMAGE_CROP,
  bannerRectTopToPct,
  clampBannerInnerCrop,
  computeBannerVisibleRect,
  getBannerGeomCase,
  getTeamBannerMetrics,
  getTeamImageResolutionHint,
  resolveTeamImageCrop,
  resolveTeamImageStyle,
  type BannerGeomCase,
  type BannerVisibleRect,
  type FullBannerCropValue,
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

type BannerPreviewMode = 'frame' | 'narrow' | 'medium' | 'wide';
type BannerDragMode =
  | 'both'
  | 'wide-inner'
  | 'narrow-inner'
  | 'narrow-only'
  | 'wide-only'
  | 'cross-both';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function insideRect(u: number, v: number, r: BannerVisibleRect): boolean {
  return u >= r.x && u <= r.x + r.w && v >= r.y && v <= r.y + r.h;
}

function toFullBannerCrop(crop: TeamImageCrop): FullBannerCropValue {
  const resolved = resolveTeamImageCrop(crop);
  return {
    x: resolved.x,
    y: resolved.y,
    wideX: resolved.wideX ?? resolved.x,
    wideY: resolved.wideY ?? resolved.y,
    zoom: resolved.zoom,
  };
}

function toTeamImageCrop(full: FullBannerCropValue): TeamImageCrop {
  const next: TeamImageCrop = {
    x: round1(clamp(full.x, 0, 100)),
    y: round1(clamp(full.y, 0, 100)),
    zoom: round2(clamp(full.zoom, 1, 3)),
  };
  const wx = round1(clamp(full.wideX, 0, 100));
  const wy = round1(clamp(full.wideY, 0, 100));
  if (wx !== next.x) next.wideX = wx;
  if (wy !== next.y) next.wideY = wy;
  return next;
}

/**
 * Interactive drag-to-reposition + zoom framing preview for Team Icon and Team Banner URLs.
 * - Icons: square 1:1 drag/zoom cropper with badge previews.
 * - Banners: full-image `Frame (Narrow & Wide)` editor with unused-area darkening, dashed
 *   `Narrow (3.6:1)` / `Wide (6.8:1)` outlines, independent outer/inner drag, and exact
 *   `Narrow` / `Medium` / `Wide` preview tabs.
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
  const isBanner = kind === 'banner';
  const maskId = useId().replace(/:/g, '_');

  const [imgFailed, setImgFailed] = useState(false);
  const [naturalDims, setNaturalDims] = useState<{ width: number; height: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewMode, setPreviewMode] = useState<BannerPreviewMode>('frame');
  const [hoverTarget, setHoverTarget] = useState<'narrow' | 'wide' | 'both' | null>(null);

  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<
    | {
        pointerId: number;
        kind: 'icon' | 'pan';
        startX: number;
        startY: number;
        originFull: FullBannerCropValue;
      }
    | {
        pointerId: number;
        kind: 'frame';
        mode: BannerDragMode;
        startX: number;
        startY: number;
        origNarrow: BannerVisibleRect;
        origWide: BannerVisibleRect;
      }
    | null
  >(null);

  useEffect(() => {
    setImgFailed(false);
    setNaturalDims(null);
  }, [trimmedUrl]);

  const bannerMetrics = useMemo(() => getTeamBannerMetrics(), []);
  const imgAr = naturalDims ? naturalDims.width / Math.max(1, naturalDims.height) : 5;
  const fullCrop = useMemo(() => toFullBannerCrop(crop), [crop]);

  if (!trimmedUrl) return null;

  const isDefaultCrop =
    fullCrop.x === DEFAULT_TEAM_IMAGE_CROP.x &&
    fullCrop.y === DEFAULT_TEAM_IMAGE_CROP.y &&
    fullCrop.wideX === DEFAULT_TEAM_IMAGE_CROP.x &&
    fullCrop.wideY === DEFAULT_TEAM_IMAGE_CROP.y &&
    fullCrop.zoom === DEFAULT_TEAM_IMAGE_CROP.zoom;

  const resolutionHint = naturalDims
    ? getTeamImageResolutionHint(kind, naturalDims.width, naturalDims.height)
    : null;

  const emitBannerCrop = (nextFull: FullBannerCropValue) => {
    const clamped = naturalDims
      ? clampBannerInnerCrop(nextFull, imgAr, bannerMetrics.narrow.ar, bannerMetrics.wide.ar)
      : nextFull;
    onChange(toTeamImageCrop(clamped));
  };

  const hitTestBannerFrame = (
    clientX: number,
    clientY: number,
    target: EventTarget | null,
    rect: DOMRect
  ): {
    mode: BannerDragMode;
    geomCase: BannerGeomCase;
    narrowRect: BannerVisibleRect;
    wideRect: BannerVisibleRect;
    cursor: string;
  } => {
    const geomCase = getBannerGeomCase(imgAr, bannerMetrics.narrow.ar, bannerMetrics.wide.ar);
    const narrowRect = computeBannerVisibleRect(
      imgAr,
      bannerMetrics.narrow.ar,
      fullCrop.x,
      fullCrop.y,
      fullCrop.zoom
    );
    const wideRect = computeBannerVisibleRect(
      imgAr,
      bannerMetrics.wide.ar,
      fullCrop.wideX,
      fullCrop.wideY,
      fullCrop.zoom
    );

    const pillEl = target instanceof HTMLElement ? target.closest('[data-drag-role]') : null;
    const pillRole = pillEl?.getAttribute('data-drag-role');
    if (pillRole === 'wide') {
      if (geomCase === 'wide_in_narrow') {
        return {
          mode: 'wide-inner',
          geomCase,
          narrowRect,
          wideRect,
          cursor: fullCrop.zoom > 1.01 ? 'move' : 'ns-resize',
        };
      }
      if (geomCase === 'narrow_in_wide') {
        return { mode: 'both', geomCase, narrowRect, wideRect, cursor: 'grab' };
      }
      return { mode: 'wide-only', geomCase, narrowRect, wideRect, cursor: 'grab' };
    }
    if (pillRole === 'narrow') {
      if (geomCase === 'narrow_in_wide') {
        return {
          mode: 'narrow-inner',
          geomCase,
          narrowRect,
          wideRect,
          cursor: fullCrop.zoom > 1.01 ? 'move' : 'ew-resize',
        };
      }
      if (geomCase === 'wide_in_narrow') {
        return { mode: 'both', geomCase, narrowRect, wideRect, cursor: 'grab' };
      }
      return { mode: 'narrow-only', geomCase, narrowRect, wideRect, cursor: 'grab' };
    }

    const u = (clientX - rect.left) / Math.max(1, rect.width);
    const v = (clientY - rect.top) / Math.max(1, rect.height);
    const inNarrow = insideRect(u, v, narrowRect);
    const inWide = insideRect(u, v, wideRect);

    if (geomCase === 'wide_in_narrow') {
      if (inWide) {
        return {
          mode: 'wide-inner',
          geomCase,
          narrowRect,
          wideRect,
          cursor: fullCrop.zoom > 1.01 ? 'move' : 'ns-resize',
        };
      }
      return { mode: 'both', geomCase, narrowRect, wideRect, cursor: 'grab' };
    }
    if (geomCase === 'narrow_in_wide') {
      if (inNarrow) {
        return {
          mode: 'narrow-inner',
          geomCase,
          narrowRect,
          wideRect,
          cursor: fullCrop.zoom > 1.01 ? 'move' : 'ew-resize',
        };
      }
      return { mode: 'both', geomCase, narrowRect, wideRect, cursor: 'grab' };
    }
    if (inNarrow && inWide) {
      return { mode: 'cross-both', geomCase, narrowRect, wideRect, cursor: 'move' };
    }
    if (inNarrow) return { mode: 'narrow-only', geomCase, narrowRect, wideRect, cursor: 'grab' };
    if (inWide) return { mode: 'wide-only', geomCase, narrowRect, wideRect, cursor: 'grab' };
    return { mode: 'both', geomCase, narrowRect, wideRect, cursor: 'grab' };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || imgFailed) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const frame = frameRef.current;
    if (!frame) return;

    if (isBanner && previewMode === 'frame') {
      const rect = frame.getBoundingClientRect();
      const hit = hitTestBannerFrame(e.clientX, e.clientY, e.target, rect);
      dragRef.current = {
        pointerId: e.pointerId,
        kind: 'frame',
        mode: hit.mode,
        startX: e.clientX,
        startY: e.clientY,
        origNarrow: hit.narrowRect,
        origWide: hit.wideRect,
      };
    } else {
      dragRef.current = {
        pointerId: e.pointerId,
        kind: isBanner ? 'pan' : 'icon',
        startX: e.clientX,
        startY: e.clientY,
        originFull: fullCrop,
      };
    }

    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failures
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const drag = dragRef.current;

    if (!drag) {
      if (!disabled && isBanner && previewMode === 'frame') {
        const hit = hitTestBannerFrame(e.clientX, e.clientY, e.target, rect);
        frame.style.cursor = hit.cursor;
        const nextHover: 'narrow' | 'wide' | 'both' =
          hit.mode === 'wide-inner' || hit.mode === 'wide-only'
            ? 'wide'
            : hit.mode === 'narrow-inner' || hit.mode === 'narrow-only'
              ? 'narrow'
              : 'both';
        if (nextHover !== hoverTarget) setHoverTarget(nextHover);
      }
      return;
    }

    if (drag.pointerId !== e.pointerId) return;

    if (drag.kind === 'frame') {
      const dxNorm = (e.clientX - drag.startX) / width;
      const dyNorm = (e.clientY - drag.startY) / height;
      const { origNarrow: n0, origWide: w0 } = drag;

      let nextX = fullCrop.x;
      let nextY = fullCrop.y;
      let nextWideX = fullCrop.wideX;
      let nextWideY = fullCrop.wideY;

      if (drag.mode === 'both') {
        const uLeft = Math.min(n0.x, w0.x);
        const uTop = Math.min(n0.y, w0.y);
        const uRight = Math.max(n0.x + n0.w, w0.x + w0.w);
        const uBottom = Math.max(n0.y + n0.h, w0.y + w0.h);
        const shiftX = clamp(dxNorm, -uLeft, 1 - uRight);
        const shiftY = clamp(dyNorm, -uTop, 1 - uBottom);

        nextX = bannerRectTopToPct(n0.x + shiftX, n0.w);
        nextY = bannerRectTopToPct(n0.y + shiftY, n0.h);
        nextWideX = bannerRectTopToPct(w0.x + shiftX, w0.w);
        nextWideY = bannerRectTopToPct(w0.y + shiftY, w0.h);
      } else if (drag.mode === 'wide-inner') {
        const maxWideTop = Math.max(n0.y, n0.y + (n0.h - w0.h));
        const nextWideTop = clamp(w0.y + dyNorm, n0.y, maxWideTop);
        nextWideY = bannerRectTopToPct(nextWideTop, w0.h);
        if (1 - n0.w > 1e-4) {
          const nextLeft = clamp(n0.x + dxNorm, 0, 1 - n0.w);
          nextX = bannerRectTopToPct(nextLeft, n0.w);
          nextWideX = nextX;
        }
      } else if (drag.mode === 'narrow-inner') {
        const maxNarrowLeft = Math.max(w0.x, w0.x + (w0.w - n0.w));
        const nextNarrowLeft = clamp(n0.x + dxNorm, w0.x, maxNarrowLeft);
        nextX = bannerRectTopToPct(nextNarrowLeft, n0.w);
        if (1 - w0.h > 1e-4) {
          const nextTop = clamp(w0.y + dyNorm, 0, 1 - w0.h);
          nextWideY = bannerRectTopToPct(nextTop, w0.h);
          nextY = nextWideY;
        }
      } else if (drag.mode === 'narrow-only') {
        nextX = bannerRectTopToPct(n0.x + dxNorm, n0.w);
        nextY = bannerRectTopToPct(n0.y + dyNorm, n0.h);
      } else if (drag.mode === 'wide-only') {
        nextWideX = bannerRectTopToPct(w0.x + dxNorm, w0.w);
        nextWideY = bannerRectTopToPct(w0.y + dyNorm, w0.h);
      } else {
        nextX = bannerRectTopToPct(n0.x + dxNorm, n0.w);
        nextY = bannerRectTopToPct(n0.y + dyNorm, n0.h);
        nextWideX = bannerRectTopToPct(w0.x + dxNorm, w0.w);
        nextWideY = bannerRectTopToPct(w0.y + dyNorm, w0.h);
      }

      emitBannerCrop({
        x: nextX,
        y: nextY,
        wideX: nextWideX,
        wideY: nextWideY,
        zoom: fullCrop.zoom,
      });
      return;
    }

    const sensitivity = 100 / Math.max(1, drag.originFull.zoom);
    const deltaX = ((e.clientX - drag.startX) / width) * sensitivity;
    const deltaY = ((e.clientY - drag.startY) / height) * sensitivity;

    if (drag.kind === 'icon') {
      onChange({
        x: round1(clamp(drag.originFull.x - deltaX, 0, 100)),
        y: round1(clamp(drag.originFull.y - deltaY, 0, 100)),
        zoom: drag.originFull.zoom,
      });
      return;
    }

    // Banner single-viewport preview pan
    const orig = drag.originFull;
    if (previewMode === 'narrow') {
      emitBannerCrop({
        ...orig,
        x: round1(clamp(orig.x - deltaX, 0, 100)),
        y: round1(clamp(orig.y - deltaY, 0, 100)),
      });
    } else if (previewMode === 'wide') {
      emitBannerCrop({
        ...orig,
        wideX: round1(clamp(orig.wideX - deltaX, 0, 100)),
        wideY: round1(clamp(orig.wideY - deltaY, 0, 100)),
      });
    } else {
      emitBannerCrop({
        x: round1(clamp(orig.x - deltaX, 0, 100)),
        y: round1(clamp(orig.y - deltaY, 0, 100)),
        wideX: round1(clamp(orig.wideX - deltaX, 0, 100)),
        wideY: round1(clamp(orig.wideY - deltaY, 0, 100)),
        zoom: orig.zoom,
      });
    }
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
      const nextDims = { width: img.naturalWidth, height: img.naturalHeight };
      setNaturalDims(nextDims);
      if (isBanner) {
        const loadedAr = nextDims.width / Math.max(1, nextDims.height);
        const clamped = clampBannerInnerCrop(
          fullCrop,
          loadedAr,
          bannerMetrics.narrow.ar,
          bannerMetrics.wide.ar
        );
        if (
          clamped.x !== fullCrop.x ||
          clamped.y !== fullCrop.y ||
          clamped.wideX !== fullCrop.wideX ||
          clamped.wideY !== fullCrop.wideY
        ) {
          onChange(toTeamImageCrop(clamped));
        }
      }
    }
  };

  const handleReset = () => {
    onChange({ ...DEFAULT_TEAM_IMAGE_CROP });
  };

  const handleZoomChange = (nextZoom: number) => {
    const z = round2(nextZoom);
    if (isBanner) {
      emitBannerCrop({ ...fullCrop, zoom: z });
    } else {
      onChange({
        x: fullCrop.x,
        y: fullCrop.y,
        zoom: z,
      });
    }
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

  // Icon editor (unchanged square 1:1 framing UX)
  if (!isBanner) {
    const iconImgStyle = resolveTeamImageStyle(fullCrop);
    return (
      <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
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
              width: '84px',
              height: '84px',
              flexShrink: 0,
            }}
          >
            <img
              src={trimmedUrl}
              alt="Team icon framing preview"
              draggable={false}
              onLoad={handleImageLoad}
              onError={() => setImgFailed(true)}
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                pointerEvents: 'none',
                ...iconImgStyle,
              }}
            />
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Badge preview</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TeamIcon
                team={{
                  name: teamName,
                  primaryColor: colors.primary,
                  secondaryColor: colors.secondary,
                  iconUrl: trimmedUrl,
                  iconCrop: crop,
                }}
                size={28}
              />
              <TeamIcon
                team={{
                  name: teamName,
                  primaryColor: colors.primary,
                  secondaryColor: colors.secondary,
                  iconUrl: trimmedUrl,
                  iconCrop: crop,
                }}
                size={20}
              />
            </div>
          </div>
        </div>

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
              value={fullCrop.zoom}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              style={{ flex: 1, minWidth: '80px', accentColor: colors.primary }}
            />
            <span style={{ fontVariantNumeric: 'tabular-nums', minWidth: '2.8em', textAlign: 'right' }}>
              {fullCrop.zoom.toFixed(1)}x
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
  }

  // Banner editor: full-image Frame (Narrow & Wide) + exact Narrow / Medium / Wide preview tabs
  const narrowLabel = `Narrow (${bannerMetrics.narrow.ar.toFixed(1)}:1)`;
  const mediumLabel = `Medium (${bannerMetrics.medium.ar.toFixed(1)}:1)`;
  const wideLabel = `Wide (${bannerMetrics.wide.ar.toFixed(1)}:1)`;

  const geomCase = getBannerGeomCase(imgAr, bannerMetrics.narrow.ar, bannerMetrics.wide.ar);
  const narrowRect = computeBannerVisibleRect(
    imgAr,
    bannerMetrics.narrow.ar,
    fullCrop.x,
    fullCrop.y,
    fullCrop.zoom
  );
  const wideRect = computeBannerVisibleRect(
    imgAr,
    bannerMetrics.wide.ar,
    fullCrop.wideX,
    fullCrop.wideY,
    fullCrop.zoom
  );

  const medX = round1(lerp(fullCrop.x, fullCrop.wideX, bannerMetrics.tMedium));
  const medY = round1(lerp(fullCrop.y, fullCrop.wideY, bannerMetrics.tMedium));

  const dragHint = disabled
    ? null
    : previewMode === 'frame'
      ? geomCase === 'wide_in_narrow'
        ? 'Drag the Narrow outer box to move both together · Drag the Wide inner box up/down for desktop framing'
        : geomCase === 'narrow_in_wide'
          ? 'Drag the Wide outer box to move both together · Drag the Narrow inner box left/right for mobile framing'
          : 'Drag Narrow or Wide boxes (or their labels) independently'
      : `Drag inside the preview to pan the ${
          previewMode === 'narrow' ? narrowLabel : previewMode === 'medium' ? mediumLabel : wideLabel
        } crop`;

  const activePreviewAr =
    previewMode === 'narrow'
      ? bannerMetrics.narrow.ar
      : previewMode === 'medium'
        ? bannerMetrics.medium.ar
        : bannerMetrics.wide.ar;
  const activePreviewWidth =
    previewMode === 'narrow'
      ? 'min(100%, 360px)'
      : previewMode === 'medium'
        ? 'min(100%, 670px)'
        : '100%';
  const activePreviewStyle = resolveTeamImageStyle(
    previewMode === 'narrow'
      ? { x: fullCrop.x, y: fullCrop.y, zoom: fullCrop.zoom }
      : previewMode === 'medium'
        ? { x: medX, y: medY, zoom: fullCrop.zoom }
        : { x: fullCrop.wideX, y: fullCrop.wideY, zoom: fullCrop.zoom }
  );

  const isFrameMode = previewMode === 'frame';

  return (
    <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Segmented Viewport Selector */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <div className="banner-crop-seg-bar" role="group" aria-label="Banner framing viewport">
          {(
            [
              { id: 'frame', label: 'Frame (Narrow & Wide)' },
              { id: 'narrow', label: narrowLabel },
              { id: 'medium', label: mediumLabel },
              { id: 'wide', label: wideLabel },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="banner-crop-seg-btn"
              aria-pressed={previewMode === tab.id}
              onClick={() => setPreviewMode(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span
          style={{
            fontSize: '0.7rem',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-mono)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          Narrow: {fullCrop.x.toFixed(0)}%, {fullCrop.y.toFixed(0)}% · Wide:{' '}
          {fullCrop.wideX.toFixed(0)}%, {fullCrop.wideY.toFixed(0)}%
        </span>
      </div>

      {/* Editor Stage */}
      <div
        style={{
          borderRadius: '8px',
          backgroundColor: 'var(--bg-surface-elevated)',
          border: '1px dashed var(--border-strong)',
          padding: '10px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <div
          ref={frameRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            if (!dragRef.current && hoverTarget !== null) setHoverTarget(null);
          }}
          style={{
            position: 'relative',
            overflow: 'hidden',
            borderRadius: '8px',
            border: `2px solid ${colors.primary}`,
            boxShadow: colors.isSolid ? undefined : `0 0 0 1.5px ${colors.secondary}`,
            backgroundColor: '#020617',
            touchAction: disabled ? 'auto' : 'none',
            cursor: disabled ? 'default' : isDragging ? 'grabbing' : 'grab',
            userSelect: 'none',
            ...(isFrameMode
              ? {
                  aspectRatio: `${imgAr} / 1`,
                  width: `min(100%, ${Math.round(300 * imgAr)}px)`,
                }
              : {
                  aspectRatio: `${activePreviewAr} / 1`,
                  width: activePreviewWidth,
                }),
          }}
        >
          <img
            src={trimmedUrl}
            alt="Team banner framing preview"
            draggable={false}
            onLoad={handleImageLoad}
            onError={() => setImgFailed(true)}
            style={
              isFrameMode
                ? {
                    width: '100%',
                    height: '100%',
                    display: 'block',
                    objectFit: 'contain',
                    pointerEvents: 'none',
                  }
                : {
                    width: '100%',
                    height: '100%',
                    display: 'block',
                    pointerEvents: 'none',
                    ...activePreviewStyle,
                  }
            }
          />

          {isFrameMode ? (
            <>
              {/* Single dark scrim over ONLY unused / never-shown regions */}
              <svg
                viewBox="0 0 1000 1000"
                preserveAspectRatio="none"
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  pointerEvents: 'none',
                }}
              >
                <defs>
                  <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000">
                    <rect x="0" y="0" width="1000" height="1000" fill="#ffffff" />
                    <rect
                      x={narrowRect.x * 1000}
                      y={narrowRect.y * 1000}
                      width={narrowRect.w * 1000}
                      height={narrowRect.h * 1000}
                      fill="#000000"
                    />
                    <rect
                      x={wideRect.x * 1000}
                      y={wideRect.y * 1000}
                      width={wideRect.w * 1000}
                      height={wideRect.h * 1000}
                      fill="#000000"
                    />
                  </mask>
                </defs>
                <rect
                  x="0"
                  y="0"
                  width="1000"
                  height="1000"
                  fill="#020617"
                  fillOpacity="0.74"
                  mask={`url(#${maskId})`}
                />
              </svg>

              {/* Narrow (3.6:1) dashed border */}
              <div
                style={{
                  position: 'absolute',
                  left: `${narrowRect.x * 100}%`,
                  top: `${narrowRect.y * 100}%`,
                  width: `${narrowRect.w * 100}%`,
                  height: `${narrowRect.h * 100}%`,
                  border: '2px dashed #38bdf8',
                  boxShadow:
                    !disabled && (hoverTarget === 'narrow' || hoverTarget === 'both')
                      ? '0 0 0 2px rgba(56, 189, 248, 0.55), inset 0 0 0 1px rgba(15, 23, 42, 0.5)'
                      : 'inset 0 0 0 1px rgba(15, 23, 42, 0.5)',
                  zIndex: geomCase === 'narrow_in_wide' ? 4 : 3,
                  pointerEvents: 'none',
                }}
              >
                {!disabled && (
                  <span
                    data-drag-role="narrow"
                    className="banner-crop-handle-pill"
                    style={{
                      top: '6px',
                      left: '6px',
                      backgroundColor: 'rgba(2, 132, 199, 0.94)',
                      cursor: geomCase === 'narrow_in_wide' && fullCrop.zoom <= 1.01 ? 'ew-resize' : 'grab',
                    }}
                  >
                    ⋮⋮ {narrowLabel}
                  </span>
                )}
              </div>

              {/* Wide (6.8:1) dashed border */}
              <div
                style={{
                  position: 'absolute',
                  left: `${wideRect.x * 100}%`,
                  top: `${wideRect.y * 100}%`,
                  width: `${wideRect.w * 100}%`,
                  height: `${wideRect.h * 100}%`,
                  border: '2px dashed #f59e0b',
                  boxShadow:
                    !disabled && (hoverTarget === 'wide' || hoverTarget === 'both')
                      ? '0 0 0 2px rgba(245, 158, 11, 0.55), inset 0 0 0 1px rgba(15, 23, 42, 0.5)'
                      : 'inset 0 0 0 1px rgba(15, 23, 42, 0.5)',
                  zIndex: geomCase === 'narrow_in_wide' ? 3 : 4,
                  pointerEvents: 'none',
                }}
              >
                {!disabled && (
                  <span
                    data-drag-role="wide"
                    className="banner-crop-handle-pill"
                    style={{
                      bottom: '6px',
                      right: '6px',
                      backgroundColor: 'rgba(217, 119, 6, 0.94)',
                      cursor: geomCase === 'wide_in_narrow' && fullCrop.zoom <= 1.01 ? 'ns-resize' : 'grab',
                    }}
                  >
                    ⋮⋮ {wideLabel}
                  </span>
                )}
              </div>
            </>
          ) : (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  previewMode === 'medium'
                    ? 'linear-gradient(to top, rgba(15, 23, 42, 0.72) 0%, rgba(15, 23, 42, 0.05) 65%)'
                    : 'linear-gradient(to top, rgba(15, 23, 42, 0.85) 0%, rgba(15, 23, 42, 0.08) 60%)',
                display: 'flex',
                alignItems: 'flex-end',
                padding: previewMode === 'narrow' ? '6px 8px' : '10px 12px',
                pointerEvents: 'none',
              }}
            >
              {previewMode !== 'medium' && (
                <span
                  style={{
                    fontSize: previewMode === 'narrow' ? '0.78rem' : '0.92rem',
                    fontWeight: 700,
                    color: '#f8fafc',
                  }}
                >
                  {teamName || 'Team Name'}
                </span>
              )}
            </div>
          )}
        </div>

        {dragHint && (
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
            {dragHint}
          </div>
        )}

        {isFrameMode && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              fontSize: '0.72rem',
              color: 'var(--text-muted)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span
                aria-hidden="true"
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '3px',
                  border: '1px solid #64748b',
                  backgroundColor: 'rgba(2, 6, 23, 0.74)',
                  display: 'inline-block',
                }}
              />
              Never shown
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span
                aria-hidden="true"
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '3px',
                  border: '2px dashed #38bdf8',
                  display: 'inline-block',
                }}
              />
              {narrowLabel}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span
                aria-hidden="true"
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '3px',
                  border: '2px dashed #f59e0b',
                  display: 'inline-block',
                }}
              />
              {wideLabel}
            </span>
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
            value={fullCrop.zoom}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            style={{ flex: 1, minWidth: '80px', accentColor: colors.primary }}
          />
          <span style={{ fontVariantNumeric: 'tabular-nums', minWidth: '2.8em', textAlign: 'right' }}>
            {fullCrop.zoom.toFixed(1)}x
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
