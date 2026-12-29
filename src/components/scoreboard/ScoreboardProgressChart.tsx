import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ScoreChartPoint } from '../../domain/scoring';
import { resolveTeamColors } from '../../domain/teamColors';
import { MOBILE_TOUCH_MEDIA_QUERY, isMobileTouchViewport } from '../../utils/boardViewport';
import { computeTooltipCoords } from '../ui/FloatingPopoverTooltip';
import { TeamIcon } from '../ui/TeamSwatch';
import { ChartPointTooltip } from './ChartPointTooltip';
import type { TeamDefinition } from '../../types';

export const MAX_CHART_ZOOM = 50;
export const MIN_CHART_WINDOW_MS = 5 * 60 * 1000;
const OVERLAP_HIT_RADIUS_PX = 6;
const DOT_HIT_TARGET_RADIUS = 10;

export interface ChartTimeWindow {
  startTs: number;
  endTs: number;
}

export interface ChartYWindow {
  minVal: number;
  maxVal: number;
}

export interface ScoreboardChartTick {
  ts: number;
  frac: number;
  anchor: 'start' | 'middle' | 'end';
  label: string;
}

/**
 * Computes responsive SVG viewBox dimensions for the Timeline chart so it
 * stretches across wide desktop cards while fitting narrow mobile screens without forced overflow.
 */
export function computeScoreboardChartDimensions(containerWidth: number): {
  width: number;
  height: number;
} {
  const safeWidth =
    Number.isFinite(containerWidth) && containerWidth > 0 ? Math.floor(containerWidth) : 1100;
  const width = Math.max(320, safeWidth);
  const height = Math.max(240, Math.min(400, Math.round(width * 0.29)));
  return { width, height };
}

/**
 * Builds evenly spaced X-axis time ticks scaled to chart width and visible span, omitting
 * intermediate ticks whose formatted label duplicates the previous kept tick or the end tick.
 */
export function buildChartTimeTicks(
  minTs: number,
  maxTs: number,
  chartWidth: number
): ScoreboardChartTick[] {
  const span = maxTs - minTs;
  const sameLocalDay =
    new Date(minTs).toDateString() === new Date(maxTs).toDateString();
  const showTimeOnly = span > 0 && span < 12 * 3600 * 1000 && sameLocalDay;
  const showTime = span < 48 * 3600 * 1000;

  const formatLabel = (ts: number) => {
    if (showTimeOnly) {
      return new Date(ts).toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    if (showTime) {
      return new Date(ts).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return new Date(ts).toLocaleDateString();
  };

  if (maxTs <= minTs) {
    return [{ ts: minTs, frac: 0, anchor: 'start', label: formatLabel(minTs) }];
  }

  const fractions =
    chartWidth >= 960
      ? [0, 0.25, 0.5, 0.75, 1]
      : chartWidth >= 600
        ? [0, 0.5, 1]
        : [0, 1];

  const endLabel = formatLabel(maxTs);
  const ticks: ScoreboardChartTick[] = [];

  for (let i = 0; i < fractions.length; i += 1) {
    const frac = fractions[i];
    const ts = minTs + span * frac;
    const isStart = i === 0;
    const isEnd = i === fractions.length - 1;
    const label = isEnd ? endLabel : formatLabel(ts);

    if (!isStart && !isEnd) {
      const prevLabel = ticks[ticks.length - 1]?.label;
      if (label === prevLabel || label === endLabel) continue;
    }

    ticks.push({
      ts,
      frac,
      anchor: isStart ? 'start' : isEnd ? 'end' : 'middle',
      label,
    });
  }

  return ticks;
}

export function getMinChartSpan(fullSpan: number): number {
  if (!Number.isFinite(fullSpan) || fullSpan <= 0) return 0;
  return Math.min(fullSpan, Math.max(fullSpan / MAX_CHART_ZOOM, MIN_CHART_WINDOW_MS));
}

export function clampChartWindow(
  window: ChartTimeWindow,
  minTs: number,
  maxTs: number
): ChartTimeWindow {
  const fullSpan = Math.max(0, maxTs - minTs);
  if (fullSpan <= 0) {
    return { startTs: minTs, endTs: maxTs };
  }

  const minSpan = getMinChartSpan(fullSpan);
  const requestedSpan = Number.isFinite(window.endTs - window.startTs)
    ? window.endTs - window.startTs
    : fullSpan;
  const span = Math.max(minSpan, Math.min(fullSpan, requestedSpan));

  let startTs = Number.isFinite(window.startTs) ? window.startTs : minTs;
  if (startTs < minTs) startTs = minTs;
  if (startTs + span > maxTs) startTs = maxTs - span;

  return {
    startTs,
    endTs: startTs + span,
  };
}

/**
 * Zooms the visible X-axis window around `anchorFrac` (0 = left edge, 1 = right edge).
 * Returns `null` when zoomed all the way back out to the full timeline.
 */
export function zoomChartWindow(params: {
  currentWindow: ChartTimeWindow | null;
  minTs: number;
  maxTs: number;
  factor: number;
  anchorFrac?: number;
}): ChartTimeWindow | null {
  const { currentWindow, minTs, maxTs, factor, anchorFrac = 0.5 } = params;
  const fullSpan = maxTs - minTs;
  if (!Number.isFinite(fullSpan) || fullSpan <= 0 || !Number.isFinite(factor) || factor <= 0) {
    return null;
  }

  const clampedAnchor = Math.max(0, Math.min(1, anchorFrac));
  const active = currentWindow
    ? clampChartWindow(currentWindow, minTs, maxTs)
    : { startTs: minTs, endTs: maxTs };
  const currentSpan = active.endTs - active.startTs;
  const minSpan = getMinChartSpan(fullSpan);
  const nextSpan = Math.max(minSpan, Math.min(fullSpan, currentSpan / factor));

  if (nextSpan >= fullSpan * 0.999) {
    return null;
  }

  const anchorTs = active.startTs + currentSpan * clampedAnchor;
  const nextStartTs = anchorTs - nextSpan * clampedAnchor;
  return clampChartWindow({ startTs: nextStartTs, endTs: nextStartTs + nextSpan }, minTs, maxTs);
}

/**
 * Shifts the visible time window by `deltaFrac` of the current window width (positive shifts right).
 */
export function panChartWindow(params: {
  currentWindow: ChartTimeWindow;
  minTs: number;
  maxTs: number;
  deltaFrac: number;
}): ChartTimeWindow {
  const { currentWindow, minTs, maxTs, deltaFrac } = params;
  const active = clampChartWindow(currentWindow, minTs, maxTs);
  const span = active.endTs - active.startTs;
  const shift = span * deltaFrac;
  return clampChartWindow(
    { startTs: active.startTs + shift, endTs: active.endTs + shift },
    minTs,
    maxTs
  );
}

export function clampChartYWindow(window: ChartYWindow, fullMaxVal: number): ChartYWindow {
  const safeMax = Math.max(1, fullMaxVal);
  const minSpan = Math.min(safeMax, Math.max(1, safeMax / MAX_CHART_ZOOM));
  const reqSpan = Number.isFinite(window.maxVal - window.minVal)
    ? window.maxVal - window.minVal
    : safeMax;
  const span = Math.max(minSpan, Math.min(safeMax, reqSpan));
  let minVal = Number.isFinite(window.minVal) ? window.minVal : 0;
  if (minVal < 0) minVal = 0;
  if (minVal + span > safeMax) minVal = safeMax - span;
  return { minVal, maxVal: minVal + span };
}

/**
 * Zooms the visible Y-axis window around `anchorFracFromBottom` (0 = bottom edge, 1 = top edge).
 * Returns `null` when zoomed all the way back out to `[0, fullMaxVal]`.
 */
export function zoomChartYWindow(params: {
  currentWindow: ChartYWindow | null;
  fullMaxVal: number;
  factor: number;
  anchorFracFromBottom?: number;
}): ChartYWindow | null {
  const { currentWindow, fullMaxVal, factor, anchorFracFromBottom = 0.5 } = params;
  const safeMax = Math.max(1, fullMaxVal);
  if (!Number.isFinite(factor) || factor <= 0 || safeMax <= 1) return null;

  const clampedAnchor = Math.max(0, Math.min(1, anchorFracFromBottom));
  const active = currentWindow
    ? clampChartYWindow(currentWindow, safeMax)
    : { minVal: 0, maxVal: safeMax };
  const currentSpan = active.maxVal - active.minVal;
  const minSpan = Math.min(safeMax, Math.max(1, safeMax / MAX_CHART_ZOOM));
  const nextSpan = Math.max(minSpan, Math.min(safeMax, currentSpan / factor));

  if (nextSpan >= safeMax * 0.999) {
    return null;
  }

  const anchorVal = active.minVal + currentSpan * clampedAnchor;
  const nextMinVal = anchorVal - nextSpan * clampedAnchor;
  return clampChartYWindow({ minVal: nextMinVal, maxVal: nextMinVal + nextSpan }, safeMax);
}

/**
 * Shifts the visible Y-axis window by `deltaFrac` of the current window height (positive shifts up).
 */
export function panChartYWindow(params: {
  currentWindow: ChartYWindow;
  fullMaxVal: number;
  deltaFrac: number;
}): ChartYWindow {
  const { currentWindow, fullMaxVal, deltaFrac } = params;
  const active = clampChartYWindow(currentWindow, fullMaxVal);
  const span = active.maxVal - active.minVal;
  const shift = span * deltaFrac;
  return clampChartYWindow(
    { minVal: active.minVal + shift, maxVal: active.maxVal + shift },
    fullMaxVal
  );
}

/**
 * Returns the maximum score visible inside `[viewStartTs, viewEndTs]`, including each team's
 * baseline score carried in from the last event at or before `viewStartTs` (floor 1).
 */
export function computeVisibleMaxScore(
  chartSeries: ScoreChartPoint[],
  chartTeamIds: string[],
  viewStartTs: number,
  viewEndTs: number
): number {
  let maxVal = 1;
  if (chartSeries.length === 0 || chartTeamIds.length === 0) return maxVal;

  let baselinePoint: ScoreChartPoint | null = null;
  for (const pt of chartSeries) {
    if (pt.timestamp <= viewStartTs) {
      baselinePoint = pt;
    } else if (pt.timestamp <= viewEndTs) {
      for (const tid of chartTeamIds) {
        const val = pt.scores[tid] || 0;
        if (val > maxVal) maxVal = val;
      }
    } else {
      break;
    }
  }

  if (baselinePoint) {
    for (const tid of chartTeamIds) {
      const val = baselinePoint.scores[tid] || 0;
      if (val > maxVal) maxVal = val;
    }
  }

  return maxVal;
}

export interface ScoreboardProgressChartProps {
  chartSeries: ScoreChartPoint[];
  chartTeamIds: string[];
  teams: Record<string, TeamDefinition>;
  hidePoints: boolean;
  canSeeContributors: boolean;
  showProgressionHint?: boolean;
  resetKey: string;
  ownTeamId?: string | null;
  rankByTeamId?: Record<string, number>;
}

export const ScoreboardProgressChart: React.FC<ScoreboardProgressChartProps> = ({
  chartSeries,
  chartTeamIds,
  teams,
  hidePoints,
  canSeeContributors,
  resetKey,
  ownTeamId = null,
  rankByTeamId = {},
}) => {
  const clipId = useId().replace(/:/g, '');
  const [chartContainerEl, setChartContainerEl] = useState<HTMLDivElement | null>(null);
  const [chartContainerWidth, setChartContainerWidth] = useState<number>(1100);
  const [viewWindow, setViewWindow] = useState<ChartTimeWindow | null>(null);
  const [viewYWindow, setViewYWindow] = useState<ChartYWindow | null>(null);
  const [activePoints, setActivePoints] = useState<ScoreChartPoint[]>([]);
  const [isPinnedTouch, setIsPinnedTouch] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [isMobileTouch, setIsMobileTouch] = useState<boolean>(() => isMobileTouchViewport());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(MOBILE_TOUCH_MEDIA_QUERY);
    const onChange = () => setIsMobileTouch(mql.matches);
    onChange();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, []);

  const [isLegendOpen, setIsLegendOpen] = useState(false);
  const [teamSearch, setTeamSearch] = useState('');
  const [enabledIds, setEnabledIds] = useState<Set<string>>(() => new Set(chartTeamIds));

  const svgRef = useRef<SVGSVGElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchPointsRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startWindow: ChartTimeWindow;
    startYWindow: ChartYWindow;
    moved: boolean;
  } | null>(null);
  const pinchStateRef = useRef<{
    initialDistance: number;
    initialWindow: ChartTimeWindow;
    initialYWindow: ChartYWindow;
    anchorFracX: number;
    anchorFracY: number;
  } | null>(null);

  const chartTeamIdsKey = chartTeamIds.join(',');
  useEffect(() => {
    setEnabledIds(new Set(chartTeamIds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, chartTeamIdsKey]);

  const activeTeamIds = useMemo(
    () => chartTeamIds.filter((id) => enabledIds.has(id)),
    [chartTeamIds, enabledIds]
  );

  const orderedChecklistTeamIds = useMemo(() => {
    const sorted = [...chartTeamIds].sort((a, b) => {
      const aOwn = ownTeamId && a === ownTeamId ? 1 : 0;
      const bOwn = ownTeamId && b === ownTeamId ? 1 : 0;
      if (aOwn !== bOwn) return bOwn - aOwn;
      const ra = rankByTeamId[a] ?? 9999;
      const rb = rankByTeamId[b] ?? 9999;
      if (ra !== rb) return ra - rb;
      return (teams[a]?.name || a).localeCompare(teams[b]?.name || b);
    });
    const q = teamSearch.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((id) => (teams[id]?.name || id).toLowerCase().includes(q));
  }, [chartTeamIds, ownTeamId, rankByTeamId, teams, teamSearch]);

  const minTs = chartSeries[0]?.timestamp ?? 0;
  const maxTs = chartSeries[chartSeries.length - 1]?.timestamp ?? minTs + 86400000;
  const fullSpan = Math.max(0, maxTs - minTs);
  const canZoom = chartSeries.length > 0 && (fullSpan > MIN_CHART_WINDOW_MS || activeTeamIds.length > 0);

  const fullMaxScore = useMemo(
    () => computeVisibleMaxScore(chartSeries, activeTeamIds, minTs, maxTs),
    [chartSeries, activeTeamIds, minTs, maxTs]
  );

  const effectiveWindow = useMemo<ChartTimeWindow>(() => {
    if (!viewWindow || fullSpan <= 0) {
      return { startTs: minTs, endTs: maxTs };
    }
    const clamped = clampChartWindow(viewWindow, minTs, maxTs);
    return clamped.endTs - clamped.startTs >= fullSpan * 0.999
      ? { startTs: minTs, endTs: maxTs }
      : clamped;
  }, [viewWindow, minTs, maxTs, fullSpan]);

  const effectiveYWindow = useMemo<ChartYWindow>(() => {
    if (!viewYWindow || fullMaxScore <= 1) {
      return { minVal: 0, maxVal: fullMaxScore };
    }
    const clamped = clampChartYWindow(viewYWindow, fullMaxScore);
    return clamped.maxVal - clamped.minVal >= fullMaxScore * 0.999
      ? { minVal: 0, maxVal: fullMaxScore }
      : clamped;
  }, [viewYWindow, fullMaxScore]);

  const isXZoomed =
    fullSpan > 0 && effectiveWindow.endTs - effectiveWindow.startTs < fullSpan * 0.999;
  const isYZoomed =
    fullMaxScore > 1 && effectiveYWindow.maxVal - effectiveYWindow.minVal < fullMaxScore * 0.999;
  const isZoomed = isXZoomed || isYZoomed;

  const zoomFactorX =
    isXZoomed && effectiveWindow.endTs > effectiveWindow.startTs
      ? fullSpan / (effectiveWindow.endTs - effectiveWindow.startTs)
      : 1;
  const zoomFactorY =
    isYZoomed && effectiveYWindow.maxVal > effectiveYWindow.minVal
      ? fullMaxScore / (effectiveYWindow.maxVal - effectiveYWindow.minVal)
      : 1;
  const zoomFactor = Math.max(zoomFactorX, zoomFactorY);

  // Reset zoom/pan and dismiss tooltip whenever event or team filter changes
  useEffect(() => {
    setViewWindow(null);
    setViewYWindow(null);
    setActivePoints([]);
    setIsPinnedTouch(false);
    setIsPanning(false);
  }, [resetKey]);

  // Measure container width dynamically via ResizeObserver
  useEffect(() => {
    if (!chartContainerEl) return;
    const measure = () => {
      const nextWidth = Math.floor(chartContainerEl.getBoundingClientRect().width);
      if (nextWidth > 0) {
        setChartContainerWidth(nextWidth);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(chartContainerEl);
    return () => observer.disconnect();
  }, [chartContainerEl]);

  const { width: chartW, height: chartH } = computeScoreboardChartDimensions(chartContainerWidth);
  const padL = chartW < 440 ? 34 : 44;
  const padR = chartW < 440 ? 12 : 20;
  const padT = 18;
  const padB = 34;
  const plotW = Math.max(100, chartW - padL - padR);
  const plotH = Math.max(100, chartH - padT - padB);

  const viewStartTs = effectiveWindow.startTs;
  const viewEndTs = effectiveWindow.endTs;
  const viewSpanTs = Math.max(1, viewEndTs - viewStartTs);
  const viewMinVal = effectiveYWindow.minVal;
  const viewMaxVal = effectiveYWindow.maxVal;
  const viewSpanVal = Math.max(1e-6, viewMaxVal - viewMinVal);

  const timeTicks = useMemo(
    () => buildChartTimeTicks(viewStartTs, viewEndTs, chartContainerWidth < 340 ? 320 : chartW),
    [viewStartTs, viewEndTs, chartW, chartContainerWidth]
  );

  const toX = useCallback(
    (ts: number) => padL + ((ts - viewStartTs) / viewSpanTs) * plotW,
    [padL, viewStartTs, viewSpanTs, plotW]
  );
  const toY = useCallback(
    (val: number) => padT + plotH - ((val - viewMinVal) / viewSpanVal) * plotH,
    [padT, plotH, viewMinVal, viewSpanVal]
  );

  const pointRadius = chartSeries.length > 100 ? 3.2 : 4.2;

  const dismissTooltip = useCallback(() => {
    setActivePoints([]);
    setIsPinnedTouch(false);
  }, []);

  const positionTooltip = useCallback((clientX: number, clientY: number) => {
    pointerRef.current = { x: clientX, y: clientY };
    const el = tooltipRef.current;
    if (!el) return;
    const coords = computeTooltipCoords(
      clientX,
      clientY,
      el.offsetWidth,
      el.offsetHeight,
      window.innerWidth,
      window.innerHeight
    );
    el.style.left = `${coords.left}px`;
    el.style.top = `${coords.top}px`;
  }, []);

  const clientToPlotFracs = useCallback(
    (clientX: number, clientY: number): { fracX: number; fracYFromBottom: number } => {
      const svg = svgRef.current;
      if (!svg) return { fracX: 0.5, fracYFromBottom: 0.5 };
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { fracX: 0.5, fracYFromBottom: 0.5 };
      const svgX = ((clientX - rect.left) / rect.width) * chartW;
      const svgY = ((clientY - rect.top) / rect.height) * chartH;
      const fracX = Math.max(0, Math.min(1, (svgX - padL) / plotW));
      const fracYFromBottom = Math.max(0, Math.min(1, 1 - (svgY - padT) / plotH));
      return { fracX, fracYFromBottom };
    },
    [chartW, chartH, padL, padT, plotW, plotH]
  );

  // Convert visible points to plotted coordinates once for cluster lookup
  const visibleDotEntries = useMemo(() => {
    const activeSet = new Set(activeTeamIds);
    const entries: Array<{ point: ScoreChartPoint; cx: number; cy: number; key: string }> = [];
    for (let i = 0; i < chartSeries.length; i += 1) {
      const pt = chartSeries[i];
      if (pt.timestamp < viewStartTs || pt.timestamp > viewEndTs) continue;
      if (!activeSet.has(pt.activeTeamId)) continue;
      const val = pt.scores[pt.activeTeamId] || 0;
      if (val < viewMinVal - viewSpanVal * 0.05 || val > viewMaxVal + viewSpanVal * 0.05) {
        continue;
      }
      entries.push({
        point: pt,
        cx: toX(pt.timestamp),
        cy: toY(val),
        key: `${pt.activeTeamId}_${pt.timestamp}_${pt.kind}_${pt.tileId ?? i}`,
      });
    }
    return entries;
  }, [chartSeries, activeTeamIds, viewStartTs, viewEndTs, viewMinVal, viewMaxVal, viewSpanVal, toX, toY]);

  const findClusterAt = useCallback(
    (target: ScoreChartPoint): ScoreChartPoint[] => {
      const tx = toX(target.timestamp);
      const ty = toY(target.scores[target.activeTeamId] || 0);
      const radiusSq = OVERLAP_HIT_RADIUS_PX * OVERLAP_HIT_RADIUS_PX;
      const matches: ScoreChartPoint[] = [];
      for (const entry of visibleDotEntries) {
        const dx = entry.cx - tx;
        const dy = entry.cy - ty;
        if (dx * dx + dy * dy <= radiusSq) {
          matches.push(entry.point);
        }
      }
      return matches.length > 0 ? matches : [target];
    },
    [visibleDotEntries, toX, toY]
  );

  // Non-passive wheel handler: zooms BOTH X & Y ONLY when Ctrl/Meta is held
  useEffect(() => {
    const el = chartContainerEl;
    if (!el || !canZoom) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      dismissTooltip();
      const { fracX, fracYFromBottom } = clientToPlotFracs(e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.25 : 0.8;
      if (fullSpan > MIN_CHART_WINDOW_MS) {
        setViewWindow((prev) =>
          zoomChartWindow({
            currentWindow: prev,
            minTs,
            maxTs,
            factor,
            anchorFrac: fracX,
          })
        );
      }
      setViewYWindow((prev) =>
        zoomChartYWindow({
          currentWindow: prev,
          fullMaxVal: fullMaxScore,
          factor,
          anchorFracFromBottom: fracYFromBottom,
        })
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [chartContainerEl, canZoom, clientToPlotFracs, dismissTooltip, minTs, maxTs, fullSpan, fullMaxScore]);

  // Prevent browser page-zoom from hijacking 2-finger pinch gestures on non-mobile touch devices
  useEffect(() => {
    if (isMobileTouch) return;
    const el = chartContainerEl;
    if (!el || !canZoom) return;
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    };
    const onGesture = (e: Event) => {
      e.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('gesturestart', onGesture, { passive: false });
    el.addEventListener('gesturechange', onGesture, { passive: false });
    return () => {
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('gesturestart', onGesture);
      el.removeEventListener('gesturechange', onGesture);
    };
  }, [chartContainerEl, canZoom, isMobileTouch]);

  // Dismiss pinned touch tooltip when tapping outside the chart
  useEffect(() => {
    if (!isPinnedTouch || !activePoints.length) return;
    const onPointerDown = (e: PointerEvent) => {
      if (svgRef.current && svgRef.current.contains(e.target as Node)) return;
      dismissTooltip();
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [isPinnedTouch, activePoints.length, dismissTooltip]);

  const handleZoomBy = (factor: number) => {
    if (!canZoom) return;
    dismissTooltip();
    if (fullSpan > MIN_CHART_WINDOW_MS) {
      setViewWindow((prev) =>
        zoomChartWindow({
          currentWindow: prev,
          minTs,
          maxTs,
          factor,
          anchorFrac: 0.5,
        })
      );
    }
    setViewYWindow((prev) =>
      zoomChartYWindow({
        currentWindow: prev,
        fullMaxVal: fullMaxScore,
        factor,
        anchorFracFromBottom: 0.5,
      })
    );
  };

  const handleReset = () => {
    dismissTooltip();
    setViewWindow(null);
    setViewYWindow(null);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isMobileTouch && e.pointerType === 'touch') return;
    if (e.pointerType === 'touch') {
      touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPointsRef.current.size === 2 && canZoom) {
        const pts = Array.from(touchPointsRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (dist > 10) {
          const { fracX, fracYFromBottom } = clientToPlotFracs(
            (pts[0].x + pts[1].x) / 2,
            (pts[0].y + pts[1].y) / 2
          );
          pinchStateRef.current = {
            initialDistance: dist,
            initialWindow: effectiveWindow,
            initialYWindow: effectiveYWindow,
            anchorFracX: fracX,
            anchorFracY: fracYFromBottom,
          };
          dragStateRef.current = null;
          dismissTooltip();
        }
        return;
      }
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!isZoomed) return;

    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWindow: effectiveWindow,
      startYWindow: effectiveYWindow,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isMobileTouch && e.pointerType === 'touch') return;
    if (e.pointerType === 'touch' && touchPointsRef.current.has(e.pointerId)) {
      touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinchStateRef.current && touchPointsRef.current.size >= 2) {
      const pts = Array.from(touchPointsRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const scaleRatio = dist / Math.max(1, pinchStateRef.current.initialDistance);
      if (fullSpan > MIN_CHART_WINDOW_MS) {
        setViewWindow(
          zoomChartWindow({
            currentWindow: pinchStateRef.current.initialWindow,
            minTs,
            maxTs,
            factor: scaleRatio,
            anchorFrac: pinchStateRef.current.anchorFracX,
          })
        );
      }
      setViewYWindow(
        zoomChartYWindow({
          currentWindow: pinchStateRef.current.initialYWindow,
          fullMaxVal: fullMaxScore,
          factor: scaleRatio,
          anchorFracFromBottom: pinchStateRef.current.anchorFracY,
        })
      );
      return;
    }

    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const deltaPxX = e.clientX - drag.startClientX;
    const deltaPxY = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(deltaPxX, deltaPxY) > 4) {
      drag.moved = true;
      setIsPanning(true);
      dismissTooltip();
    }
    if (!drag.moved) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const plotPxW = rect.width > 0 ? (plotW / chartW) * rect.width : plotW;
    const plotPxH = rect.height > 0 ? (plotH / chartH) * rect.height : plotH;
    if (isXZoomed) {
      setViewWindow(
        panChartWindow({
          currentWindow: drag.startWindow,
          minTs,
          maxTs,
          deltaFrac: -deltaPxX / Math.max(1, plotPxW),
        })
      );
    }
    if (isYZoomed) {
      setViewYWindow(
        panChartYWindow({
          currentWindow: drag.startYWindow,
          fullMaxVal: fullMaxScore,
          deltaFrac: deltaPxY / Math.max(1, plotPxH),
        })
      );
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isMobileTouch && e.pointerType === 'touch') return;
    touchPointsRef.current.delete(e.pointerId);
    if (touchPointsRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    if (dragStateRef.current?.pointerId === e.pointerId) {
      dragStateRef.current = null;
      setIsPanning(false);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!canZoom) return;
    dismissTooltip();
    const { fracX, fracYFromBottom } = clientToPlotFracs(e.clientX, e.clientY);
    if (fullSpan > MIN_CHART_WINDOW_MS) {
      setViewWindow((prev) =>
        zoomChartWindow({
          currentWindow: prev,
          minTs,
          maxTs,
          factor: 2,
          anchorFrac: fracX,
        })
      );
    }
    setViewYWindow((prev) =>
      zoomChartYWindow({
        currentWindow: prev,
        fullMaxVal: fullMaxScore,
        factor: 2,
        anchorFracFromBottom: fracYFromBottom,
      })
    );
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (isPinnedTouch && e.target === e.currentTarget) {
      dismissTooltip();
    }
  };

  const applyPreset = (preset: 'all' | 'top3' | 'mine' | 'clear') => {
    if (preset === 'all') {
      setEnabledIds(new Set(chartTeamIds));
    } else if (preset === 'clear') {
      setEnabledIds(new Set());
    } else if (preset === 'mine') {
      setEnabledIds(ownTeamId && chartTeamIds.includes(ownTeamId) ? new Set([ownTeamId]) : new Set());
    } else {
      const next = new Set<string>();
      for (const tid of chartTeamIds) {
        const r = rankByTeamId[tid];
        if ((r !== undefined && r <= 3) || (ownTeamId && tid === ownTeamId)) {
          next.add(tid);
        }
      }
      if (next.size === 0) {
        for (const tid of chartTeamIds.slice(0, 3)) next.add(tid);
      }
      setEnabledIds(next);
    }
  };

  const toggleTeamId = (tid: string) => {
    setEnabledIds((prev) => {
      const next = new Set(prev);
      if (next.has(tid)) {
        next.delete(tid);
      } else {
        next.add(tid);
      }
      return next;
    });
  };

  const activePointSet = useMemo(() => new Set(activePoints), [activePoints]);
  const isAtMaxZoom =
    isXZoomed && effectiveWindow.endTs - effectiveWindow.startTs <= getMinChartSpan(fullSpan) * 1.01;
  const lineEndX = toX(Math.min(viewEndTs, maxTs));

  return (
    <div className="card" style={{ marginBottom: '1.5rem' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.65rem',
          marginBottom: '0.65rem',
        }}
      >
        <h2
          style={{
            fontSize: '1.15rem',
            margin: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <TrendingUp size={18} color="var(--accent-primary)" />
          <span>Timeline</span>
        </h2>

        <div className="tl-toolbar">
          {chartTeamIds.length > 0 && (
            <button
              type="button"
              className={`btn ${isLegendOpen ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '4px 10px', fontSize: '0.76rem', height: '30px' }}
              aria-expanded={isLegendOpen}
              onClick={() => setIsLegendOpen((v) => !v)}
            >
              <SlidersHorizontal size={13} />
              <span>
                Teams &amp; Legend ({activeTeamIds.length}/{chartTeamIds.length})
              </span>
              {isLegendOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          )}

          {chartSeries.length > 0 && (
            <div className="tl-zoom-group" aria-label="Chart zoom controls">
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => handleZoomBy(0.65)}
                disabled={!isZoomed}
                title="Zoom out"
                aria-label="Zoom out chart"
                style={{ width: '30px', height: '30px', padding: 0 }}
              >
                <ZoomOut size={15} />
              </button>
              <span className="scoreboard-chart-zoom-badge" aria-live="polite">
                {zoomFactor >= 10
                  ? `${Math.round(zoomFactor)}x`
                  : `${zoomFactor.toFixed(zoomFactor === 1 ? 0 : 1)}x`}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => handleZoomBy(1.6)}
                disabled={!canZoom || isAtMaxZoom}
                title="Zoom in"
                aria-label="Zoom in chart"
                style={{ width: '30px', height: '30px', padding: 0 }}
              >
                <ZoomIn size={15} />
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleReset}
                disabled={!isZoomed}
                title="Reset chart zoom and pan"
                style={{ padding: '4px 10px', fontSize: '0.76rem', height: '30px' }}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Expandable Combined Teams & Legend Panel */}
      {isLegendOpen && chartTeamIds.length > 0 && (
        <div className="tl-filter-panel">
          <div className="tl-filter-top">
            <div className="tl-preset-group">
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                onClick={() => applyPreset('all')}
              >
                All
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                onClick={() => applyPreset('top3')}
              >
                {ownTeamId && chartTeamIds.includes(ownTeamId) ? 'Top 3 + Mine' : 'Top 3'}
              </button>
              {ownTeamId && chartTeamIds.includes(ownTeamId) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                  onClick={() => applyPreset('mine')}
                >
                  Mine
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                onClick={() => applyPreset('clear')}
              >
                Clear
              </button>
            </div>
            <input
              type="search"
              className="input tl-search-input"
              placeholder="Search teams..."
              value={teamSearch}
              onChange={(e) => setTeamSearch(e.target.value)}
            />
          </div>

          <div className="tl-filter-grid">
            {orderedChecklistTeamIds.map((tid) => {
              const tc = resolveTeamColors(teams[tid]);
              const isOwn = Boolean(ownTeamId && tid === ownTeamId);
              const rank = rankByTeamId[tid];
              const swatchBg = tc.isSolid
                ? tc.primary
                : `linear-gradient(90deg, ${tc.primary} 0%, ${tc.primary} 50%, ${tc.secondary} 50%, ${tc.secondary} 100%)`;
              return (
                <label
                  key={tid}
                  className={`tl-filter-row${isOwn ? ' is-own-row' : ''}`}
                  style={
                    isOwn
                      ? ({
                          '--own-primary': tc.primary,
                          '--own-secondary': tc.secondary,
                        } as React.CSSProperties)
                      : undefined
                  }
                >
                  <input
                    type="checkbox"
                    checked={enabledIds.has(tid)}
                    onChange={() => toggleTeamId(tid)}
                  />
                  <TeamIcon team={teams[tid]} size={16} />
                  <span className="tl-line-swatch" style={{ background: swatchBg }} />
                  <span className="tl-filter-row-name">{teams[tid]?.name || tid}</span>
                  {rank !== undefined && <span className="tl-filter-row-rank">#{rank}</span>}
                </label>
              );
            })}
            {orderedChecklistTeamIds.length === 0 && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '0.25rem' }}>
                No matching teams.
              </div>
            )}
          </div>
        </div>
      )}

      {chartSeries.length === 0 ? (
        <div
          style={{
            padding: '2rem',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '0.88rem',
          }}
        >
          No scored completions recorded yet for the chart.
        </div>
      ) : (
        <div ref={setChartContainerEl} style={{ width: '100%' }}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${chartW} ${chartH}`}
            style={{
              width: '100%',
              height: `${chartH}px`,
              display: 'block',
              touchAction: isMobileTouch ? 'auto' : isZoomed ? 'none' : 'pan-y',
              cursor: isPanning ? 'grabbing' : isZoomed ? 'grab' : 'default',
              userSelect: 'none',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            onDoubleClick={handleDoubleClick}
            onClick={handleSvgClick}
          >
            <defs>
              <clipPath id={clipId}>
                <rect x={padL} y={padT - 8} width={plotW} height={plotH + 16} />
              </clipPath>
            </defs>

            {/* Horizontal grid lines & Y ticks */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const rawVal = viewMinVal + viewSpanVal * frac;
              const val = Math.round(rawVal);
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={chartW - padR}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 8}
                    y={y}
                    textAnchor="end"
                    dominantBaseline="central"
                    fill="var(--text-muted)"
                    fontSize={11}
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Vertical grid lines & X time ticks */}
            {timeTicks.map((tick) => {
              const x = padL + tick.frac * plotW;
              const isIntermediate = tick.anchor === 'middle';
              return (
                <g key={`${tick.frac}_${tick.label}`}>
                  {isIntermediate && (
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={padT + plotH}
                      stroke="var(--border-subtle)"
                      strokeDasharray="3 4"
                      opacity={0.55}
                    />
                  )}
                  <text
                    x={x}
                    y={chartH - 10}
                    textAnchor={tick.anchor}
                    fill="var(--text-muted)"
                    fontSize={chartW < 440 ? 10 : 11}
                  >
                    {tick.label}
                  </text>
                </g>
              );
            })}

            {/* Clipped stepped team lines */}
            <g clipPath={`url(#${clipId})`}>
              {activeTeamIds.map((tid) => {
                const tc = resolveTeamColors(teams[tid]);

                let baselineScore = 0;
                for (const pt of chartSeries) {
                  if (pt.timestamp <= viewStartTs) {
                    baselineScore = pt.scores[tid] || 0;
                  } else {
                    break;
                  }
                }

                let d = `M ${padL} ${toY(baselineScore)}`;
                let lastScore = baselineScore;

                for (const pt of chartSeries) {
                  if (pt.timestamp <= viewStartTs) continue;
                  if (pt.timestamp > viewEndTs) break;
                  const x = toX(pt.timestamp);
                  const currScore = pt.scores[tid] || 0;
                  d += ` L ${x} ${toY(lastScore)} L ${x} ${toY(currScore)}`;
                  lastScore = currScore;
                }

                if (lineEndX > padL) {
                  d += ` L ${lineEndX} ${toY(lastScore)}`;
                }

                return (
                  <g key={tid}>
                    <path
                      d={d}
                      fill="none"
                      stroke={tc.primary}
                      strokeWidth={tc.isSolid ? 2.6 : 2.8}
                    />
                    {!tc.isSolid && (
                      <path
                        d={d}
                        fill="none"
                        stroke={tc.secondary}
                        strokeWidth={2.8}
                        strokeDasharray="10 10"
                      />
                    )}
                  </g>
                );
              })}

              {/* Visible data dots + generous invisible hit targets */}
              {visibleDotEntries.map(({ point, cx, cy, key }) => {
                const tc = resolveTeamColors(teams[point.activeTeamId]);
                const isHighlighted = activePointSet.has(point);
                return (
                  <g key={key}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isHighlighted ? 6.2 : pointRadius}
                      fill={tc.primary}
                      stroke={tc.isSolid ? 'var(--bg-surface)' : tc.secondary}
                      strokeWidth={tc.isSolid ? 1.5 : 2}
                      style={{ pointerEvents: 'none' }}
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={DOT_HIT_TARGET_RADIUS}
                      fill="transparent"
                      style={{ cursor: 'pointer' }}
                      onPointerEnter={(e) => {
                        if (e.pointerType !== 'mouse' || isPanning) return;
                        pointerRef.current = { x: e.clientX, y: e.clientY };
                        setIsPinnedTouch(false);
                        setActivePoints(findClusterAt(point));
                        positionTooltip(e.clientX, e.clientY);
                      }}
                      onPointerMove={(e) => {
                        if (e.pointerType !== 'mouse' || isPanning) return;
                        positionTooltip(e.clientX, e.clientY);
                      }}
                      onPointerLeave={(e) => {
                        if (e.pointerType !== 'mouse' || isPinnedTouch) return;
                        dismissTooltip();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        pointerRef.current = { x: e.clientX, y: e.clientY };
                        setIsPinnedTouch(true);
                        setActivePoints(findClusterAt(point));
                        positionTooltip(e.clientX, e.clientY);
                      }}
                    />
                  </g>
                );
              })}
            </g>
          </svg>

          {canZoom && !isMobileTouch && (
            <div className="scoreboard-chart-hint">
              Ctrl + scroll or double-click • Drag to pan when zoomed
            </div>
          )}

          <ChartPointTooltip
            points={activePoints}
            teams={teams}
            hidePoints={hidePoints}
            canSeeContributors={canSeeContributors}
            tooltipRef={tooltipRef}
            initialPointerRef={pointerRef}
            onDismiss={dismissTooltip}
          />
        </div>
      )}
    </div>
  );
};
