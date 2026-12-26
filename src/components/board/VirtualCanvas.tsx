import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ZoomIn, ZoomOut, Maximize2, RotateCcw } from 'lucide-react';
import { clamp } from '../../utils/geometry';
import { createLogger } from '../../utils/logger';
import { inspectPostimgUrl } from '../../services/imageResolver';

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
  onImageDimensions?: (dims: { width: number; height: number }) => void;
  onImageStatusChange?: (status: BoardImageStatus) => void;
  onCanvasPointerMove?: (coords: { x: number; y: number }, e: React.PointerEvent) => void;
  onCanvasPointerUp?: (e: React.PointerEvent) => void;
  disablePan?: boolean;
  children: React.ReactNode;
}

function isSupportedImageScheme(url: string): boolean {
  return /^(?:https?:\/\/|data:image\/|\/)/i.test(url);
}

export const VirtualCanvas: React.FC<VirtualCanvasProps> = ({
  virtualWidth = 3000,
  virtualHeight = 2000,
  backgroundImageUrl,
  onImageDimensions,
  onImageStatusChange,
  onCanvasPointerMove,
  onCanvasPointerUp,
  disablePan = false,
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

  const dragStartRef = useRef({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0 });
  const didDragRef = useRef(false);

  const updateTransform = useCallback((nextScale: number, nextPan: { x: number; y: number }) => {
    scaleRef.current = nextScale;
    panRef.current = nextPan;
    setScale(nextScale);
    setPan(nextPan);
  }, []);

  // Probe background image validity & natural dimensions when backgroundImageUrl changes
  useEffect(() => {
    const trimmed = backgroundImageUrl?.trim() || '';
    if (!trimmed) {
      setImageLoadState('idle');
      onImageStatusChangeRef.current?.({ state: 'idle' });
      return;
    }

    if (!isSupportedImageScheme(trimmed)) {
      setImageLoadState('error');
      onImageStatusChangeRef.current?.({
        state: 'error',
        url: trimmed,
        reason: 'Invalid image URL — must start with https:// or http://.',
      });
      return;
    }

    let active = true;
    setImageLoadState('loading');
    onImageStatusChangeRef.current?.({ state: 'loading', url: trimmed });

    const img = new Image();
    img.onload = () => {
      if (!active) return;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setImageLoadState('loaded');
        onImageStatusChangeRef.current?.({
          state: 'loaded',
          url: trimmed,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
        onImageDimensionsRef.current?.({
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      } else {
        setImageLoadState('error');
        onImageStatusChangeRef.current?.({
          state: 'error',
          url: trimmed,
          reason: 'Image loaded with empty dimensions — check that this is a valid direct image URL.',
        });
      }
    };
    img.onerror = () => {
      if (!active) return;
      const info = inspectPostimgUrl(trimmed);
      setImageLoadState('error');
      onImageStatusChangeRef.current?.({
        state: 'error',
        url: trimmed,
        reason: info.isViewerPage
          ? 'This is a Postimg webpage link, not a direct image URL.'
          : 'Image failed to load — check that this is a valid direct image URL.',
      });
    };
    img.src = trimmed;
    return () => {
      active = false;
    };
  }, [backgroundImageUrl]);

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
      style={{
        position: 'relative',
        width: '100%',
        height: '75vh',
        minHeight: '560px',
        background: 'radial-gradient(ellipse at center, #0f172a 0%, #020617 100%)',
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

        {/* Optional Custom Board Background Image (keyed to prevent stale bitmap bleed across boards) */}
        {backgroundImageUrl && imageLoadState !== 'error' && (
          <image
            key={backgroundImageUrl}
            href={backgroundImageUrl}
            x={0}
            y={0}
            width={virtualWidth}
            height={virtualHeight}
            preserveAspectRatio="none"
          />
        )}

        {/* Grid Guidelines in Virtual Coordinate Space */}
        <g stroke="rgba(255,255,255,0.035)" strokeWidth={1} style={{ pointerEvents: 'none' }}>
          {Array.from({ length: Math.ceil(virtualWidth / 200) }).map((_, i) => (
            <line key={`vx_${i}`} x1={i * 200} y1={0} x2={i * 200} y2={virtualHeight} />
          ))}
          {Array.from({ length: Math.ceil(virtualHeight / 200) }).map((_, i) => (
            <line key={`vy_${i}`} x1={0} y1={i * 200} x2={virtualWidth} y2={i * 200} />
          ))}
        </g>

        {children}
      </svg>
    </div>
  );
};
