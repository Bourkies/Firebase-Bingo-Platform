import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ZoomIn, ZoomOut, Maximize2, RotateCcw, Loader2 } from 'lucide-react';
import { clamp } from '../../utils/geometry';
import { createLogger } from '../../utils/logger';
import { inspectPostimgUrl } from '../../services/imageResolver';
import {
  getCachedBoardImage,
  loadAndDecodeBoardImage,
  resolveProgressiveImageStrategy,
} from '../../utils/boardImageCache';

const log = createLogger('Canvas');

export type BoardImageStatus =
  | { state: 'idle' }
  | { state: 'loading'; url: string }
  | { state: 'loaded'; url: string; width: number; height: number }
  | { state: 'error'; url: string; reason: string };

interface VirtualCanvasProps {
  virtualWidth?: number;
  virtualHeight?: number;
  backgroundImageUrl?: string | null;
  lowResBackgroundImageUrl?: string | null;
  canvasBackgroundColor?: string | null;
  preferLowRes?: boolean;
  statusNotice?: string | null;
  onImageDimensions?: (dims: { width: number; height: number }) => void;
  onImageStatusChange?: (status: BoardImageStatus) => void;
  onCanvasPointerMove?: (coords: { x: number; y: number }, e: React.PointerEvent) => void;
  onCanvasPointerUp?: (e: React.PointerEvent) => void;
  disablePan?: boolean;
  fillHeight?: boolean;
  children: React.ReactNode;
}

function isSupportedImageScheme(url: string): boolean {
  return /^(?:https?:\/\/|data:image\/|\/)/i.test(url);
}

export const VirtualCanvas: React.FC<VirtualCanvasProps> = ({
  virtualWidth = 3000,
  virtualHeight = 2000,
  backgroundImageUrl,
  lowResBackgroundImageUrl = null,
  canvasBackgroundColor = null,
  preferLowRes = false,
  statusNotice = null,
  onImageDimensions,
  onImageStatusChange,
  onCanvasPointerMove,
  onCanvasPointerUp,
  disablePan = false,
  fillHeight = false,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const onImageDimensionsRef = useRef(onImageDimensions);
  const onImageStatusChangeRef = useRef(onImageStatusChange);

  useEffect(() => {
    onImageDimensionsRef.current = onImageDimensions;
  }, [onImageDimensions]);

  useEffect(() => {
    onImageStatusChangeRef.current = onImageStatusChange;
  }, [onImageStatusChange]);

  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [imageLoadState, setImageLoadState] = useState<'idle' | 'loading' | 'loaded' | 'error'>(
    'idle'
  );
  const [displayedImageUrl, setDisplayedImageUrl] = useState<string | null>(null);
  const [isUpgradingFullRes, setIsUpgradingFullRes] = useState(false);

  const dragStartRef = useRef({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0 });
  const didDragRef = useRef(false);

  const updateTransform = useCallback((nextScale: number, nextPan: { x: number; y: number }) => {
    scaleRef.current = nextScale;
    panRef.current = nextPan;
    setScale(nextScale);
    setPan(nextPan);
  }, []);

  // Probe, decode & cache background image with progressive low-res -> full-res loading
  const trimmedBgUrl = backgroundImageUrl?.trim() || '';
  const rawLowResUrl = lowResBackgroundImageUrl?.trim() || '';
  const validLowResUrl =
    rawLowResUrl &&
    rawLowResUrl !== trimmedBgUrl &&
    isSupportedImageScheme(rawLowResUrl)
      ? rawLowResUrl
      : '';

  useEffect(() => {
    if (!trimmedBgUrl) {
      setDisplayedImageUrl(null);
      setIsUpgradingFullRes(false);
      setImageLoadState('idle');
      onImageStatusChangeRef.current?.({ state: 'idle' });
      return;
    }

    if (!isSupportedImageScheme(trimmedBgUrl)) {
      setDisplayedImageUrl(null);
      setIsUpgradingFullRes(false);
      setImageLoadState('error');
      onImageStatusChangeRef.current?.({
        state: 'error',
        url: trimmedBgUrl,
        reason: 'Invalid image URL — must start with https:// or http://.',
      });
      return;
    }

    const fullResCached = getCachedBoardImage(trimmedBgUrl);
    const lowResCached = validLowResUrl ? getCachedBoardImage(validLowResUrl) : null;
    const strategy = resolveProgressiveImageStrategy({
      fullResUrl: trimmedBgUrl,
      lowResUrl: validLowResUrl,
      preferLowRes,
      fullResCached: Boolean(fullResCached),
      lowResCached: Boolean(lowResCached),
    });

    if (strategy.mode === 'idle') {
      setDisplayedImageUrl(null);
      setIsUpgradingFullRes(false);
      setImageLoadState('idle');
      onImageStatusChangeRef.current?.({ state: 'idle' });
      return;
    }

    const reportError = (url: string) => {
      const info = inspectPostimgUrl(url);
      setDisplayedImageUrl(null);
      setIsUpgradingFullRes(false);
      setImageLoadState('error');
      onImageStatusChangeRef.current?.({
        state: 'error',
        url,
        reason: info.isViewerPage
          ? 'This is a Postimg webpage link, not a direct image URL.'
          : 'Image failed to load — check that this is a valid direct image URL.',
      });
    };

    if (strategy.mode === 'full_res_immediate' && fullResCached) {
      setDisplayedImageUrl(strategy.url);
      setIsUpgradingFullRes(false);
      setImageLoadState('loaded');
      onImageStatusChangeRef.current?.({
        state: 'loaded',
        url: strategy.url,
        width: fullResCached.width,
        height: fullResCached.height,
      });
      onImageDimensionsRef.current?.({
        width: fullResCached.width,
        height: fullResCached.height,
      });
      return;
    }

    let active = true;

    if (strategy.mode === 'low_res_only') {
      setIsUpgradingFullRes(false);
      if (lowResCached && lowResCached.url === strategy.primaryUrl) {
        setDisplayedImageUrl(strategy.primaryUrl);
        setImageLoadState('loaded');
        onImageStatusChangeRef.current?.({
          state: 'loaded',
          url: strategy.primaryUrl,
          width: lowResCached.width,
          height: lowResCached.height,
        });
        onImageDimensionsRef.current?.({
          width: lowResCached.width,
          height: lowResCached.height,
        });
        return;
      }

      setDisplayedImageUrl(null);
      setImageLoadState('loading');
      onImageStatusChangeRef.current?.({ state: 'loading', url: strategy.primaryUrl });

      void loadAndDecodeBoardImage(strategy.primaryUrl).then((entry) => {
        if (!active) return;
        if (entry.status === 'loaded' && entry.width > 0 && entry.height > 0) {
          setDisplayedImageUrl(strategy.primaryUrl);
          setImageLoadState('loaded');
          onImageStatusChangeRef.current?.({
            state: 'loaded',
            url: strategy.primaryUrl,
            width: entry.width,
            height: entry.height,
          });
          onImageDimensionsRef.current?.({
            width: entry.width,
            height: entry.height,
          });
          return;
        }
        // Fallback to full-res if the low-res preview URL failed to load
        void loadAndDecodeBoardImage(strategy.fallbackUrl).then((fallbackEntry) => {
          if (!active) return;
          if (
            fallbackEntry.status === 'loaded' &&
            fallbackEntry.width > 0 &&
            fallbackEntry.height > 0
          ) {
            setDisplayedImageUrl(strategy.fallbackUrl);
            setImageLoadState('loaded');
            onImageStatusChangeRef.current?.({
              state: 'loaded',
              url: strategy.fallbackUrl,
              width: fallbackEntry.width,
              height: fallbackEntry.height,
            });
            onImageDimensionsRef.current?.({
              width: fallbackEntry.width,
              height: fallbackEntry.height,
            });
          } else {
            reportError(strategy.fallbackUrl);
          }
        });
      });

      return () => {
        active = false;
      };
    }

    if (strategy.mode === 'progressive') {
      let fullResReady = false;
      let lowResShown = Boolean(strategy.initialUrl);

      if (strategy.initialUrl) {
        setDisplayedImageUrl(strategy.initialUrl);
        setImageLoadState('loaded');
      } else {
        setDisplayedImageUrl(null);
        setImageLoadState('loading');
        onImageStatusChangeRef.current?.({ state: 'loading', url: strategy.fullResUrl });

        void loadAndDecodeBoardImage(strategy.lowResUrl).then((lowEntry) => {
          if (!active || fullResReady) return;
          if (lowEntry.status === 'loaded' && lowEntry.width > 0 && lowEntry.height > 0) {
            lowResShown = true;
            setDisplayedImageUrl(strategy.lowResUrl);
            setImageLoadState('loaded');
            onImageDimensionsRef.current?.({
              width: lowEntry.width,
              height: lowEntry.height,
            });
          }
        });
      }

      setIsUpgradingFullRes(true);
      void loadAndDecodeBoardImage(strategy.fullResUrl).then((fullEntry) => {
        if (!active) return;
        setIsUpgradingFullRes(false);
        if (fullEntry.status === 'loaded' && fullEntry.width > 0 && fullEntry.height > 0) {
          fullResReady = true;
          setDisplayedImageUrl(strategy.fullResUrl);
          setImageLoadState('loaded');
          onImageStatusChangeRef.current?.({
            state: 'loaded',
            url: strategy.fullResUrl,
            width: fullEntry.width,
            height: fullEntry.height,
          });
          onImageDimensionsRef.current?.({
            width: fullEntry.width,
            height: fullEntry.height,
          });
        } else if (!lowResShown) {
          reportError(strategy.fullResUrl);
        }
      });

      return () => {
        active = false;
      };
    }

    // full_res_only
    setDisplayedImageUrl(null);
    setIsUpgradingFullRes(false);
    setImageLoadState('loading');
    onImageStatusChangeRef.current?.({ state: 'loading', url: strategy.url });

    void loadAndDecodeBoardImage(strategy.url).then((entry) => {
      if (!active) return;
      if (entry.status === 'loaded' && entry.width > 0 && entry.height > 0) {
        setDisplayedImageUrl(strategy.url);
        setImageLoadState('loaded');
        onImageStatusChangeRef.current?.({
          state: 'loaded',
          url: strategy.url,
          width: entry.width,
          height: entry.height,
        });
        onImageDimensionsRef.current?.({
          width: entry.width,
          height: entry.height,
        });
      } else {
        reportError(strategy.url);
      }
    });

    return () => {
      active = false;
    };
  }, [trimmedBgUrl, validLowResUrl, preferLowRes]);

  const fitToScreen = useCallback(() => {
    if (!containerRef.current) return;
    const { clientWidth, clientHeight } = containerRef.current;
    if (clientWidth <= 0 || clientHeight <= 0) return;

    const scaleX = (clientWidth - 32) / virtualWidth;
    const scaleY = (clientHeight - 32) / virtualHeight;
    const initialScale = clamp(Math.min(scaleX, scaleY), 0.12, 2.5);

    const initialPanX = (clientWidth - virtualWidth * initialScale) / 2;
    const initialPanY = (clientHeight - virtualHeight * initialScale) / 2;

    log.debug(
      `fitToScreen: scale=${initialScale.toFixed(3)}, pan=(${initialPanX.toFixed(0)}, ${initialPanY.toFixed(0)})`
    );
    updateTransform(initialScale, { x: initialPanX, y: initialPanY });
  }, [virtualWidth, virtualHeight, updateTransform]);

  useEffect(() => {
    fitToScreen();
    window.addEventListener('resize', fitToScreen);
    return () => window.removeEventListener('resize', fitToScreen);
  }, [fitToScreen]);

  const handleZoom = useCallback(
    (delta: number, clientX?: number, clientY?: number) => {
      const prevScale = scaleRef.current;
      const prevPan = panRef.current;
      const newScale = clamp(prevScale * (1 + delta), 0.12, 3.5);

      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const anchorX = clientX !== undefined ? clientX - rect.left : rect.width / 2;
        const anchorY = clientY !== undefined ? clientY - rect.top : rect.height / 2;

        const nextPan = {
          x: anchorX - ((anchorX - prevPan.x) / prevScale) * newScale,
          y: anchorY - ((anchorY - prevPan.y) / prevScale) * newScale,
        };
        updateTransform(newScale, nextPan);
      } else {
        updateTransform(newScale, prevPan);
      }
    },
    [updateTransform]
  );

  // Non-passive wheel listener so zooming over the canvas never scrolls the outer page
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      handleZoom(delta, e.clientX, e.clientY);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [handleZoom]);

  const clientToVirtual = useCallback((clientX: number, clientY: number) => {
    if (!containerRef.current) return { x: 0, y: 0 };
    const rect = containerRef.current.getBoundingClientRect();
    const x = (clientX - rect.left - panRef.current.x) / scaleRef.current;
    const y = (clientY - rect.top - panRef.current.y) / scaleRef.current;
    return { x, y };
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disablePan) return;
    if (e.button !== 0 && e.button !== 1) return;
    setIsDragging(true);
    didDragRef.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    panStartRef.current = { ...panRef.current };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (onCanvasPointerMove) {
      onCanvasPointerMove(clientToVirtual(e.clientX, e.clientY), e);
    }

    if (!isDragging || disablePan) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 5) {
      didDragRef.current = true;
    }
    updateTransform(scaleRef.current, {
      x: panStartRef.current.x + dx,
      y: panStartRef.current.y + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false);
    onCanvasPointerUp?.(e);
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (didDragRef.current) {
      e.stopPropagation();
      e.preventDefault();
      didDragRef.current = false;
    }
  };

  return (
    <div
      ref={containerRef}
      className={fillHeight ? 'virtual-canvas--fill' : undefined}
      style={{
        position: 'relative',
        width: '100%',
        ...(fillHeight
          ? {}
          : {
              height: '75vh',
              minHeight: '560px',
            }),
        background:
          canvasBackgroundColor?.trim() ||
          'radial-gradient(ellipse at center, var(--bg-surface-elevated) 0%, var(--bg-app) 100%)',
        borderRadius: '12px',
        border: '1px solid var(--border-subtle)',
        overflow: 'hidden',
        cursor: disablePan ? 'default' : isDragging ? 'grabbing' : 'grab',
        userSelect: 'none',
        touchAction: 'none',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onClickCapture={handleClickCapture}
    >
      {/* Floating Resolving / Loading Artwork Badge */}
      {(statusNotice || imageLoadState === 'loading' || isUpgradingFullRes) && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'absolute',
            top: '14px',
            right: '14px',
            zIndex: 30,
            pointerEvents: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            padding: '6px 11px',
            borderRadius: '9999px',
            background: 'rgba(15, 23, 42, 0.9)',
            backdropFilter: 'blur(8px)',
            border: '1px solid var(--border-strong)',
            color: '#e2e8f0',
            fontSize: '0.76rem',
            fontWeight: 600,
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <Loader2 size={14} className="spin-icon" color="var(--accent-primary)" />
          <span>
            {statusNotice ||
              (isUpgradingFullRes && displayedImageUrl
                ? 'Loading full-res artwork...'
                : 'Loading board artwork...')}
          </span>
        </div>
      )}

      {/* Floating Canvas Controls */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          bottom: '16px',
          right: '16px',
          zIndex: 30,
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          background: 'rgba(15, 23, 42, 0.88)',
          backdropFilter: 'blur(8px)',
          padding: '6px',
          borderRadius: '8px',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <span style={{ fontSize: '0.75rem', color: '#94a3b8', padding: '0 6px' }}>
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          onClick={() => handleZoom(0.2)}
          title="Zoom In"
        >
          <ZoomIn size={16} />
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          onClick={() => handleZoom(-0.2)}
          title="Zoom Out"
        >
          <ZoomOut size={16} />
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          onClick={fitToScreen}
          title="Fit to Screen"
        >
          <Maximize2 size={16} />
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          onClick={fitToScreen}
          title="Reset View"
        >
          <RotateCcw size={16} />
        </button>
      </div>

      {/* SVG Canvas Content with Transform Matrix */}
      <svg
        width={virtualWidth}
        height={virtualHeight}
        viewBox={`0 0 ${virtualWidth} ${virtualHeight}`}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
          transformOrigin: '0 0',
          position: 'absolute',
          top: 0,
          left: 0,
          pointerEvents: 'all',
        }}
      >
        <defs>
          <filter id="selected-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
          <filter id="prereq-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Grid Guidelines only on empty canvases (never overlaid on board artwork) */}
        {!trimmedBgUrl && (
          <g stroke="var(--border-subtle)" strokeOpacity={0.35} strokeWidth={1} style={{ pointerEvents: 'none' }}>
            {Array.from({ length: Math.ceil(virtualWidth / 200) }).map((_, i) => (
              <line
                key={`vx_${i}`}
                x1={i * 200}
                y1={0}
                x2={i * 200}
                y2={virtualHeight}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {Array.from({ length: Math.ceil(virtualHeight / 200) }).map((_, i) => (
              <line
                key={`vy_${i}`}
                x1={0}
                y1={i * 200}
                x2={virtualWidth}
                y2={i * 200}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        )}

        {/* Optional Custom Board Background Image (only mounted once decoded to prevent scanline repaint) */}
        {displayedImageUrl && imageLoadState === 'loaded' && (
          <image
            key={displayedImageUrl}
            href={displayedImageUrl}
            x={0}
            y={0}
            width={virtualWidth}
            height={virtualHeight}
            preserveAspectRatio="none"
          />
        )}

        {children}
      </svg>
    </div>
  );
};
