import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Sliders,
  Plus,
  Download,
  Upload,
  Trash2,
  Settings,
  Layers,
  CheckCircle2,
  Database,
  FileCode,
  Palette,
  Copy,
  X,
  Grid,
  Lock,
  Unlock,
  Undo2,
  Redo2,
  RefreshCw,
  Link,
  Clock,
  Compass,
  ShieldAlert,
  CalendarPlus,
  Archive,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react';
import { setDoc } from 'firebase/firestore';
import { useEventStore } from '../../stores/eventStore';
import { useAuthStore } from '../../stores/authStore';
import { useUIStore } from '../../stores/uiStore';
import { isSiteAdmin, isEventAdmin } from '../../types/user';
import { VirtualCanvas } from '../../components/board/VirtualCanvas';
import { SvgTile, type TileLabelMode } from '../../components/board/SvgTile';
import {
  saveEventConfig,
  saveBoardTiles,
  saveEventMeta,
  createEvent,
  setActiveEventId,
  saveTeam,
  saveTeamProgress,
  saveEventMember,
  syncLeaderboardSummary,
} from '../../services/firestore';
import { submissionDocRef, userDocRef } from '../../services/converters';
import {
  convertLegacyBoardToModern2,
  convertLegacySubmissionsToModern2,
  rescaleTilesToVirtualHeight,
} from '../../utils/legacyMigration';
import {
  DEFAULT_STATUS_STYLES,
  getConfigDefaultShape,
  normalizeShapeName,
} from '../../utils/styles';
import type {
  TileDefinition,
  TileShape,
  StatusStyleDefinition,
  TileProgressStatus,
  EventConfig,
  EventStatus,
} from '../../types';
import { createLogger } from '../../utils/logger';

const log = createLogger('Setup');

interface HistorySnapshot {
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
  config: EventConfig;
}

const OVERRIDE_STATUSES = [
  { key: 'locked', label: 'Locked' },
  { key: 'unlocked', label: 'Unlocked' },
  { key: 'partially_complete', label: 'Draft / Partial' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'needs_action', label: 'Needs Action' },
  { key: 'verified', label: 'Verified' },
];

const OVERRIDE_KEYS = [
  'color',
  'opacity',
  'borderColor',
  'borderWidth',
  'hoverBorderColor',
  'hoverBorderWidth',
  'useStampByDefault',
  'stampImageUrl',
  'stampScale',
  'stampRotation',
  'stampPosition',
  'shape',
];

function toDateTimeLocalString(ts: number | null | undefined): string {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SetupPage: React.FC = () => {
  const {
    eventId,
    defaultSiteEventId,
    events,
    config,
    tiles,
    tileOrder,
    isLoaded,
    updateLocalConfig,
    switchEvent,
    loadStarterTemplate,
  } = useEventStore();
  const { userProfile, eventMember } = useAuthStore();
  const addToast = useUIStore((s) => s.addToast);

  const siteAdmin = isSiteAdmin(userProfile);
  const adminAccess = isEventAdmin(userProfile, eventMember);
  const eventMeta = events.find((e) => e.id === eventId);
  const isArchived = eventMeta?.status === 'archived';

  const [activeTab, setActiveTab] = useState<'rules' | 'tiles' | 'styles' | 'export'>('rules');
  const [selectedTileId, setSelectedTileId] = useState<string>(tileOrder[0] || '');

  // Preview Toolbar
  const [previewStatus, setPreviewStatus] = useState<TileProgressStatus | 'default'>('default');
  const [labelMode, setLabelMode] = useState<TileLabelMode>('both');
  const [isTileDragLocked, setIsTileDragLocked] = useState<boolean>(true);
  const [prereqVisMode, setPrereqVisMode] = useState<'hide' | 'selected' | 'all'>('hide');

  // Status Styling Tab
  const [activeStyleStatus, setActiveStyleStatus] = useState<TileProgressStatus>('verified');

  // Level 3 Override Quick Adder
  const [newOverrideStatus, setNewOverrideStatus] = useState<string>('verified');
  const [newOverrideProp, setNewOverrideProp] = useState<string>('color');
  const [newOverrideVal, setNewOverrideVal] = useState<string>('#ffd700');

  // Multi-Event Create Form
  const [newEventId, setNewEventId] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);

  // Image Dimensions Probe for Aspect Ratio Helper
  const [imageDims, setImageDims] = useState<{ width: number; height: number } | null>(null);

  // Import / Export State
  const [importJsonText, setImportJsonText] = useState('');
  const [jsonFileName, setJsonFileName] = useState('');
  const [legacyBoardText, setLegacyBoardText] = useState('');
  const [legacyBoardFileName, setLegacyBoardFileName] = useState('');
  const [legacySubsText, setLegacySubsText] = useState('');
  const [legacySubsFileName, setLegacySubsFileName] = useState('');
  const [isImportingBoard, setIsImportingBoard] = useState(false);
  const [isImportingSubs, setIsImportingSubs] = useState(false);

  // Sync / Auto-Save State
  const [syncStatus, setSyncStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Drag / Resize Active Gesture
  const dragGestureRef = useRef<{
    mode: 'move' | 'resize';
    tileId: string;
    startX: number;
    startY: number;
    origBounds: { x: number; y: number; width: number; height: number };
    pushedHistory: boolean;
  } | null>(null);

  // Tile ID rename input
  const [renameIdInput, setRenameIdInput] = useState('');

  // Undo / Redo History
  const historyRef = useRef<{ past: HistorySnapshot[]; future: HistorySnapshot[] }>({
    past: [],
    future: [],
  });
  const [historyLength, setHistoryLength] = useState({ past: 0, future: 0 });

  useEffect(() => {
    if (!selectedTileId || !tiles[selectedTileId]) {
      setSelectedTileId(tileOrder[0] || '');
    }
  }, [tileOrder, tiles, selectedTileId]);

  useEffect(() => {
    setRenameIdInput(selectedTileId || '');
  }, [selectedTileId]);

  useEffect(() => {
    setImageDims(null);
  }, [config.boardImageUrl]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [eventId]);

  const pushHistorySnapshot = useCallback(() => {
    const currentSnapshot: HistorySnapshot = {
      tiles: JSON.parse(JSON.stringify(useEventStore.getState().tiles)),
      tileOrder: [...useEventStore.getState().tileOrder],
      config: JSON.parse(JSON.stringify(useEventStore.getState().config)),
    };
    historyRef.current.past.push(currentSnapshot);
    if (historyRef.current.past.length > 40) historyRef.current.past.shift();
    historyRef.current.future = [];
    setHistoryLength({ past: historyRef.current.past.length, future: 0 });
  }, []);

  const triggerDebouncedSave = useCallback(() => {
    if (!useEventStore.getState().isLoaded) return;
    if (isArchived) return;
    setSyncStatus('unsaved');
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);

    autoSaveTimerRef.current = setTimeout(async () => {
      setSyncStatus('saving');
      try {
        const st = useEventStore.getState();
        const targetId = st.eventId || st.config.id || 'default';
        await saveEventConfig(st.config, targetId);
        await saveBoardTiles(
          {
            eventId: targetId,
            tiles: st.tiles,
            tileOrder: st.tileOrder,
            version: 2,
            updatedAt: Date.now(),
          },
          targetId
        );
        setSyncStatus('saved');
      } catch (err) {
        log.error('Auto-save failed:', err);
        setSyncStatus('unsaved');
      }
    }, 1500);
  }, [isArchived]);

  const handleUndo = useCallback(() => {
    if (historyRef.current.past.length === 0) return;
    const previous = historyRef.current.past.pop()!;
    const current: HistorySnapshot = {
      tiles: JSON.parse(JSON.stringify(useEventStore.getState().tiles)),
      tileOrder: [...useEventStore.getState().tileOrder],
      config: JSON.parse(JSON.stringify(useEventStore.getState().config)),
    };
    historyRef.current.future.push(current);
    useEventStore.setState(previous);
    setHistoryLength({
      past: historyRef.current.past.length,
      future: historyRef.current.future.length,
    });
    triggerDebouncedSave();
  }, [triggerDebouncedSave]);

  const handleRedo = useCallback(() => {
    if (historyRef.current.future.length === 0) return;
    const next = historyRef.current.future.pop()!;
    const current: HistorySnapshot = {
      tiles: JSON.parse(JSON.stringify(useEventStore.getState().tiles)),
      tileOrder: [...useEventStore.getState().tileOrder],
      config: JSON.parse(JSON.stringify(useEventStore.getState().config)),
    };
    historyRef.current.past.push(current);
    useEventStore.setState(next);
    setHistoryLength({
      past: historyRef.current.past.length,
      future: historyRef.current.future.length,
    });
    triggerDebouncedSave();
  }, [triggerDebouncedSave]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  const prereqLines = useMemo(() => {
    if (prereqVisMode === 'hide') return [];
    const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const list =
      prereqVisMode === 'selected' && selectedTileId
        ? [tiles[selectedTileId]].filter(Boolean)
        : Object.values(tiles);

    list.forEach((target) => {
      (target.prerequisites || []).forEach((group) => {
        const reqIds = Array.isArray(group) ? group : [String(group)];
        reqIds.forEach((srcId) => {
          const src = tiles[srcId];
          if (!src) return;
          lines.push({
            x1: src.bounds.x + src.bounds.width / 2,
            y1: src.bounds.y + src.bounds.height / 2,
            x2: target.bounds.x + target.bounds.width / 2,
            y2: target.bounds.y + target.bounds.height / 2,
          });
        });
      });
    });
    return lines;
  }, [prereqVisMode, selectedTileId, tiles]);

  if (!adminAccess) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '800px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card">
          <ShieldAlert size={48} color="var(--danger)" style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Event Admin Access Required</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Only Event Admins or Site Admins can configure event rules, board layouts, and tile styling.
          </p>
        </div>
      </div>
    );
  }

  const activeTile = selectedTileId ? tiles[selectedTileId] || null : null;

  const ensureEventMetaIfMissing = async (targetEventId: string, cfg: EventConfig) => {
    const storeState = useEventStore.getState();
    if (!siteAdmin || storeState.events.some((e) => e.id === targetEventId)) return;
    const now = Date.now();
    await saveEventMeta({
      id: targetEventId,
      title: cfg.pageTitle || targetEventId,
      organizationName: cfg.organizationName || 'Community Platform',
      status: 'active',
      isLegacyImport: false,
      startTime: cfg.startTime ?? null,
      endTime: cfg.endTime ?? null,
      createdAt: cfg.createdAt || now,
      updatedAt: now,
    });
    if (storeState.events.length === 0) {
      await setActiveEventId(targetEventId, cfg.pageTitle || 'OSRS Clan Bingo');
    }
  };

  const handleSaveNow = async () => {
    if (isArchived && !siteAdmin) {
      addToast({ type: 'warning', title: 'Archived', message: 'Archived events are read-only.' });
      return;
    }
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setSyncStatus('saving');
    try {
      await ensureEventMetaIfMissing(eventId, config);
      await saveEventConfig(config, eventId);
      await saveBoardTiles(
        {
          eventId,
          tiles,
          tileOrder,
          version: 2,
          updatedAt: Date.now(),
        },
        eventId
      );
      setSyncStatus('saved');
      addToast({
        type: 'success',
        title: 'Board Saved',
        message: 'Event rules and all tiles synced to Firestore.',
      });
    } catch (err: any) {
      log.error('Manual save failed:', err);
      setSyncStatus('unsaved');
      addToast({ type: 'error', title: 'Save Failed', message: err?.message || 'Error saving' });
    }
  };

  const generateUniqueTileId = (): string => {
    let idx = tileOrder.length + 1;
    while (tiles[String(idx).padStart(5, '0')]) {
      idx++;
    }
    return String(idx).padStart(5, '0');
  };

  const handleUpdateTile = (
    fieldOrUpdates: keyof TileDefinition | Partial<TileDefinition>,
    value?: unknown,
    skipHistory = false
  ) => {
    if (!activeTile || !selectedTileId || isArchived) return;
    if (!skipHistory) pushHistorySnapshot();
    const updates =
      typeof fieldOrUpdates === 'string' ? { [fieldOrUpdates]: value } : fieldOrUpdates;
    const updatedTile: TileDefinition = { ...activeTile, ...updates };
    useEventStore.setState({
      tiles: { ...useEventStore.getState().tiles, [selectedTileId]: updatedTile },
    });
    triggerDebouncedSave();
  };

  const handleRenameTileId = () => {
    if (!activeTile || isArchived) return;
    const nextId = renameIdInput.trim();
    if (!nextId || nextId === activeTile.id) return;
    if (tiles[nextId]) {
      addToast({
        type: 'error',
        title: 'Duplicate ID',
        message: `Tile ID "${nextId}" already exists.`,
      });
      setRenameIdInput(activeTile.id);
      return;
    }

    pushHistorySnapshot();
    const oldId = activeTile.id;
    const nextTiles: Record<string, TileDefinition> = {};
    Object.entries(tiles).forEach(([k, t]) => {
      const updatedPrereqs = (t.prerequisites || []).map((g) =>
        g.map((reqId) => (reqId === oldId ? nextId : reqId))
      );
      if (k === oldId) {
        nextTiles[nextId] = { ...t, id: nextId, docId: nextId, prerequisites: updatedPrereqs };
      } else {
        nextTiles[k] = { ...t, prerequisites: updatedPrereqs };
      }
    });
    const nextOrder = tileOrder.map((id) => (id === oldId ? nextId : id));
    useEventStore.setState({ tiles: nextTiles, tileOrder: nextOrder });
    setSelectedTileId(nextId);
    triggerDebouncedSave();
    addToast({ type: 'success', title: 'Tile ID Renamed', message: `${oldId} → ${nextId}` });
  };

  const handleAddTile = () => {
    if (isArchived) return;
    pushHistorySnapshot();
    const newId = generateUniqueTileId();
    const newTile: TileDefinition = {
      id: newId,
      docId: newId,
      name: `Challenge Tile ${tileOrder.length + 1}`,
      description: 'Describe the drop, speedrun, or challenge criteria...',
      points: 5,
      shape: 'hexagon',
      polygonPoints: [],
      bounds: {
        x: 350 + (tileOrder.length % 5) * 60,
        y: 250 + (tileOrder.length % 5) * 60,
        width: 240,
        height: 200,
      },
      rotation: 0,
      prerequisites: [],
      overrides: null,
      iconUrl: null,
      wikiUrl: null,
      tier: 'medium',
      category: 'pvm',
      isCensored: false,
      customStyles: null,
    };
    useEventStore.setState({
      tiles: { ...tiles, [newId]: newTile },
      tileOrder: [...tileOrder, newId],
    });
    setSelectedTileId(newId);
    triggerDebouncedSave();
  };

  const handleDuplicateTile = () => {
    if (!activeTile || isArchived) return;
    pushHistorySnapshot();
    const newId = generateUniqueTileId();
    const duplicatedTile: TileDefinition = {
      ...JSON.parse(JSON.stringify(activeTile)),
      id: newId,
      docId: newId,
      name: `${activeTile.name} (Copy)`,
      bounds: {
        ...activeTile.bounds,
        x: Math.min(config.virtualWidth - activeTile.bounds.width, activeTile.bounds.x + 40),
        y: Math.min(config.virtualHeight - activeTile.bounds.height, activeTile.bounds.y + 40),
      },
    };
    useEventStore.setState({
      tiles: { ...tiles, [newId]: duplicatedTile },
      tileOrder: [...tileOrder, newId],
    });
    setSelectedTileId(newId);
    triggerDebouncedSave();
  };

  const handleDeleteTile = () => {
    if (!selectedTileId || !tiles[selectedTileId] || isArchived) return;
    if (!confirm(`Delete tile "${tiles[selectedTileId].name || selectedTileId}"?`)) return;
    pushHistorySnapshot();
    const nextTiles = { ...tiles };
    delete nextTiles[selectedTileId];
    const nextOrder = tileOrder.filter((id) => id !== selectedTileId);
    useEventStore.setState({ tiles: nextTiles, tileOrder: nextOrder });
    setSelectedTileId(nextOrder[0] || '');
    triggerDebouncedSave();
  };

  const handleNudge = (axis: 'x' | 'y', delta: number) => {
    if (!activeTile || isArchived) return;
    const maxVal = axis === 'x' ? config.virtualWidth : config.virtualHeight;
    const nextVal = Math.max(0, Math.min(maxVal, activeTile.bounds[axis] + delta));
    handleUpdateTile({ bounds: { ...activeTile.bounds, [axis]: nextVal } });
  };

  // Drag-to-move & Resize gesture handlers on VirtualCanvas
  const handleTileDragStart = (e: React.PointerEvent, tile: TileDefinition) => {
    if (isTileDragLocked || isArchived) return;
    setSelectedTileId(tile.id);
    if (activeTab !== 'tiles') setActiveTab('tiles');
    dragGestureRef.current = {
      mode: 'move',
      tileId: tile.id,
      startX: e.clientX,
      startY: e.clientY,
      origBounds: { ...tile.bounds },
      pushedHistory: false,
    };
  };

  const handleTileResizeStart = (e: React.PointerEvent, tile: TileDefinition) => {
    if (isTileDragLocked || isArchived) return;
    dragGestureRef.current = {
      mode: 'resize',
      tileId: tile.id,
      startX: e.clientX,
      startY: e.clientY,
      origBounds: { ...tile.bounds },
      pushedHistory: false,
    };
  };

  // Track start virtual coords when gesture starts via first move delta
  const gestureStartVirtualRef = useRef<{ x: number; y: number } | null>(null);

  const handleCanvasPointerMove = (coords: { x: number; y: number }) => {
    const g = dragGestureRef.current;
    if (!g) return;
    if (!gestureStartVirtualRef.current) {
      gestureStartVirtualRef.current = coords;
      return;
    }
    const dx = Math.round(coords.x - gestureStartVirtualRef.current.x);
    const dy = Math.round(coords.y - gestureStartVirtualRef.current.y);
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;

    if (!g.pushedHistory) {
      pushHistorySnapshot();
      g.pushedHistory = true;
    }

    const tile = useEventStore.getState().tiles[g.tileId];
    if (!tile) return;

    const nextBounds =
      g.mode === 'move'
        ? {
            ...g.origBounds,
            x: Math.max(0, Math.min(config.virtualWidth - g.origBounds.width, g.origBounds.x + dx)),
            y: Math.max(0, Math.min(config.virtualHeight - g.origBounds.height, g.origBounds.y + dy)),
          }
        : {
            ...g.origBounds,
            width: Math.max(24, g.origBounds.width + dx),
            height: Math.max(24, g.origBounds.height + dy),
          };

    useEventStore.setState({
      tiles: {
        ...useEventStore.getState().tiles,
        [g.tileId]: { ...tile, bounds: nextBounds },
      },
    });
  };

  const handleCanvasPointerUp = () => {
    if (dragGestureRef.current?.pushedHistory) {
      triggerDebouncedSave();
    }
    dragGestureRef.current = null;
    gestureStartVirtualRef.current = null;
  };

  // Match background image aspect ratio
  const handleMatchImageAspect = () => {
    if (!imageDims || isArchived) return;
    const oldHeight = config.virtualHeight || 2000;
    const newHeight = Math.round((config.virtualWidth || 3000) * (imageDims.height / imageDims.width));
    if (newHeight === oldHeight) return;

    pushHistorySnapshot();
    const rescaled = rescaleTilesToVirtualHeight(tiles, oldHeight, newHeight);
    useEventStore.setState({
      config: { ...config, virtualHeight: newHeight },
      tiles: rescaled,
    });
    triggerDebouncedSave();
    addToast({
      type: 'success',
      title: 'Aspect Ratio Matched',
      message: `Virtual height updated to ${newHeight}px (${imageDims.width}×${imageDims.height}) and tiles rescaled.`,
    });
  };

  // Multi-Event Actions
  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteAdmin || !newEventId.trim()) return;
    setIsCreatingEvent(true);
    try {
      const created = await createEvent({
        id: newEventId,
        title: newEventTitle || newEventId,
        organizationName: config.organizationName,
        status: 'draft',
        creatorProfile: userProfile,
      });
      setNewEventId('');
      setNewEventTitle('');
      switchEvent(created.id);
      addToast({ type: 'success', title: 'Event Created', message: `Switched to "${created.title}".` });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Create Event Failed', message: err?.message });
    } finally {
      setIsCreatingEvent(false);
    }
  };

  const handleEventStatusChange = async (status: EventStatus) => {
    if (!eventMeta) return;
    await saveEventMeta({ ...eventMeta, status });
    addToast({ type: 'success', title: 'Event Status Updated', message: `Event marked as ${status}.` });
  };

  // Level 1 Status Styles
  const currentStatusStyles = config.statusStyles || {};
  const activeStyleDef: StatusStyleDefinition =
    currentStatusStyles[activeStyleStatus] ||
    DEFAULT_STATUS_STYLES[activeStyleStatus] || {
      color: '#000000',
      opacity: 0.4,
      borderColor: 'transparent',
      borderWidth: 0,
      hoverBorderColor: '#00b8d4',
      hoverBorderWidth: 4,
      stampImageUrl: null,
      stampScale: 1,
      stampRotation: 0,
      stampPosition: 'center',
      useStampByDefault: false,
    };

  const handleUpdateStatusStyle = (updates: Partial<StatusStyleDefinition>) => {
    if (isArchived) return;
    pushHistorySnapshot();
    updateLocalConfig({
      statusStyles: {
        ...currentStatusStyles,
        [activeStyleStatus]: { ...activeStyleDef, ...updates },
      },
    });
    triggerDebouncedSave();
  };

  const handleApplyShapeToAll = (shapeName: TileShape) => {
    if (isArchived) return;
    pushHistorySnapshot();
    const nextStyles: Record<string, StatusStyleDefinition> = { ...currentStatusStyles };
    (['verified', 'submitted', 'partially_complete', 'needs_action', 'unlocked', 'locked'] as TileProgressStatus[]).forEach(
      (st) => {
        const baseDef =
          nextStyles[st] || DEFAULT_STATUS_STYLES[st] || activeStyleDef;
        nextStyles[st] = { ...baseDef, shape: shapeName };
      }
    );
    const updatedTiles: Record<string, TileDefinition> = {};
    Object.entries(tiles).forEach(([id, t]) => {
      updatedTiles[id] = { ...t, shape: shapeName };
    });
    useEventStore.setState({
      config: { ...config, statusStyles: nextStyles },
      tiles: updatedTiles,
    });
    triggerDebouncedSave();
    addToast({
      type: 'success',
      title: 'Shape Applied Board-Wide',
      message: `Updated all status styles and ${Object.keys(updatedTiles).length} tiles to "${shapeName}".`,
    });
  };

  // Level 3 Tile Overrides
  const handleAddTileOverride = () => {
    if (!activeTile || isArchived) return;
    pushHistorySnapshot();
    const existingOverrides = { ...(activeTile.overrides || {}) };
    let parsedVal: unknown = newOverrideVal;
    if (newOverrideVal === 'true') parsedVal = true;
    else if (newOverrideVal === 'false') parsedVal = false;
    else if (['opacity', 'borderWidth', 'hoverBorderWidth', 'stampScale', 'stampRotation'].includes(newOverrideProp)) {
      parsedVal = Number(newOverrideVal);
    }

    const targets =
      newOverrideStatus === '__ALL__' ? OVERRIDE_STATUSES.map((s) => s.key) : [newOverrideStatus];
    targets.forEach((stKey) => {
      existingOverrides[stKey] = {
        ...(existingOverrides[stKey] || {}),
        [newOverrideProp]: parsedVal,
      };
    });
    handleUpdateTile({ overrides: existingOverrides }, undefined, true);
  };

  const handleRemoveTileOverride = (statusKey: string, propKey: string) => {
    if (!activeTile?.overrides || isArchived) return;
    pushHistorySnapshot();
    const nextOverrides = { ...activeTile.overrides };
    const statusObj = { ...(nextOverrides[statusKey] || {}) };
    delete statusObj[propKey];
    if (Object.keys(statusObj).length === 0) delete nextOverrides[statusKey];
    else nextOverrides[statusKey] = statusObj;
    handleUpdateTile(
      { overrides: Object.keys(nextOverrides).length ? nextOverrides : null },
      undefined,
      true
    );
  };

  // Prerequisites Helpers
  const currentPrereqGroups: string[][] = Array.isArray(activeTile?.prerequisites)
    ? activeTile.prerequisites.map((g) => (Array.isArray(g) ? g : [String(g)]))
    : [];

  const handleAddPrereqToGroup = (groupIdx: number, idToAdd: string) => {
    if (!activeTile || !idToAdd || isArchived) return;
    const next = [...currentPrereqGroups];
    if (!next[groupIdx]) next[groupIdx] = [];
    if (!next[groupIdx].includes(idToAdd)) next[groupIdx] = [...next[groupIdx], idToAdd];
    handleUpdateTile({ prerequisites: next });
  };

  const handleRemovePrereqFromGroup = (groupIdx: number, idToRemove: string) => {
    if (!activeTile || isArchived) return;
    const next = currentPrereqGroups
      .map((g, i) => (i === groupIdx ? g.filter((id) => id !== idToRemove) : g))
      .filter((g) => g.length > 0);
    handleUpdateTile({ prerequisites: next });
  };

  const handleAddNewOrGroup = () => {
    if (!activeTile || isArchived) return;
    handleUpdateTile({ prerequisites: [...currentPrereqGroups, []] });
  };

  // Import / Export Handlers
  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify({ config, tiles, tileOrder }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(config.pageTitle || eventId).toLowerCase().replace(/\s+/g, '_')}_board_2.0.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const persistImportedBoard = async (
    nextConfig: EventConfig,
    nextTiles: Record<string, TileDefinition>,
    nextOrder: string[]
  ) => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setSyncStatus('saving');
    try {
      await ensureEventMetaIfMissing(eventId, nextConfig);
      await saveEventConfig(nextConfig, eventId);
      await saveBoardTiles(
        {
          eventId,
          tiles: nextTiles,
          tileOrder: nextOrder,
          version: 2,
          updatedAt: Date.now(),
        },
        eventId
      );
      setSyncStatus('saved');
    } catch (err) {
      setSyncStatus('unsaved');
      throw err;
    }
  };

  const handleImportJson = async () => {
    if (!importJsonText.trim()) {
      addToast({
        type: 'warning',
        title: 'No JSON Provided',
        message: 'Choose a JSON file or paste JSON contents before importing.',
      });
      return;
    }
    setIsImportingBoard(true);
    try {
      const parsed = JSON.parse(importJsonText);
      if (parsed && parsed.tiles && parsed.tileOrder) {
        const nextConfig = parsed.config ? { ...parsed.config, id: eventId } : config;
        pushHistorySnapshot();
        useEventStore.setState({
          tiles: parsed.tiles,
          tileOrder: parsed.tileOrder,
          config: nextConfig,
          isLoaded: true,
        });
        await persistImportedBoard(nextConfig, parsed.tiles, parsed.tileOrder);
        setImportJsonText('');
        setJsonFileName('');
        addToast({
          type: 'success',
          title: '2.0 Board Loaded & Saved',
          message: `Loaded ${parsed.tileOrder.length} tiles into "${eventId}".`,
        });
      } else if (parsed && typeof parsed === 'object' && (parsed.config || parsed.globalConfig || parsed.styles)) {
        const migrated = convertLegacyBoardToModern2(parsed, {
          existingConfig: config,
          eventId,
        });
        let nextTiles = migrated.hasTiles ? migrated.packedTiles.tiles : tiles;
        const nextOrder = migrated.hasTiles ? migrated.packedTiles.tileOrder : tileOrder;
        if (!migrated.hasTiles && migrated.hasConfig && nextOrder.length > 0) {
          const cfgShape = getConfigDefaultShape(migrated.config);
          if (cfgShape && cfgShape !== 'rectangle') {
            const reshaped: Record<string, TileDefinition> = {};
            Object.entries(nextTiles).forEach(([id, t]) => {
              reshaped[id] = t.shape === 'rectangle' ? { ...t, shape: cfgShape } : t;
            });
            nextTiles = reshaped;
          }
        }
        pushHistorySnapshot();
        useEventStore.setState({
          config: migrated.config,
          tiles: nextTiles,
          tileOrder: nextOrder,
          isLoaded: true,
        });
        await persistImportedBoard(migrated.config, nextTiles, nextOrder);
        setImportJsonText('');
        setJsonFileName('');
        if (migrated.hasTiles) {
          setSelectedTileId(migrated.packedTiles.tileOrder[0] || '');
        }
        addToast({
          type: 'success',
          title: 'Legacy 1.0 JSON Converted & Saved',
          message: migrated.hasTiles
            ? `Auto-detected Legacy 1.0 format and converted ${migrated.packedTiles.tileOrder.length} tiles & config.`
            : 'Auto-detected Legacy 1.0 format and imported config & status styles.',
        });
      } else {
        addToast({
          type: 'error',
          title: 'Invalid JSON Structure',
          message: 'Expected a 2.0 export (with "tiles" and "tileOrder") or a Legacy 1.0 export (with "config" / "styles").',
        });
      }
    } catch (err: any) {
      log.error('JSON import failed:', err);
      addToast({
        type: 'error',
        title: 'Import Failed',
        message: err?.message || 'Invalid JSON syntax or Firestore write error.',
      });
    } finally {
      setIsImportingBoard(false);
    }
  };

  const handleMigrateLegacyBoard = async () => {
    if (!legacyBoardText.trim()) {
      addToast({
        type: 'warning',
        title: 'No Legacy Input Provided',
        message: 'Choose a Legacy 1.0 config JSON or tiles CSV file (or paste contents) above first.',
      });
      return;
    }
    setIsImportingBoard(true);
    try {
      const migrated = convertLegacyBoardToModern2(legacyBoardText, {
        existingConfig: config,
        eventId,
      });
      let nextTiles = migrated.hasTiles ? migrated.packedTiles.tiles : tiles;
      const nextOrder = migrated.hasTiles ? migrated.packedTiles.tileOrder : tileOrder;
      if (!migrated.hasTiles && migrated.hasConfig && nextOrder.length > 0) {
        const cfgShape = getConfigDefaultShape(migrated.config);
        if (cfgShape && cfgShape !== 'rectangle') {
          const reshaped: Record<string, TileDefinition> = {};
          Object.entries(nextTiles).forEach(([id, t]) => {
            reshaped[id] = t.shape === 'rectangle' ? { ...t, shape: cfgShape } : t;
          });
          nextTiles = reshaped;
        }
      }
      pushHistorySnapshot();
      useEventStore.setState({
        config: migrated.config,
        tiles: nextTiles,
        tileOrder: nextOrder,
        isLoaded: true,
      });
      await persistImportedBoard(migrated.config, nextTiles, nextOrder);
      setLegacyBoardText('');
      setLegacyBoardFileName('');
      if (migrated.hasTiles) {
        setSelectedTileId(migrated.packedTiles.tileOrder[0] || '');
      }
      addToast({
        type: 'success',
        title: 'Legacy Board Converted & Saved',
        message: migrated.hasTiles
          ? `Converted & saved ${migrated.packedTiles.tileOrder.length} tiles & config into "${eventId}".`
          : `Imported & saved legacy config and status styles into "${eventId}".`,
      });
    } catch (err: any) {
      log.error('Legacy board conversion failed:', err);
      addToast({
        type: 'error',
        title: 'Migration Error',
        message: err?.message || 'Invalid legacy format or save failure.',
      });
    } finally {
      setIsImportingBoard(false);
    }
  };

  const handleMigrateLegacySubmissions = async () => {
    if (!legacySubsText.trim()) {
      addToast({
        type: 'warning',
        title: 'No Submissions Provided',
        message: 'Choose a Legacy Submissions CSV/JSON file (or paste contents) above first.',
      });
      return;
    }
    setIsImportingSubs(true);
    try {
      await ensureEventMetaIfMissing(eventId, config);
      const result = convertLegacySubmissionsToModern2(
        legacySubsText,
        eventId,
        tiles,
        config.scoreOnVerifiedOnly
      );

      // Persist legacy users (unclaimable legacy_*), teams, members, submissions, progress, and summary
      for (const u of Object.values(result.legacyUsers)) {
        await setDoc(userDocRef(u.uid), u, { merge: true });
      }
      for (const t of Object.values(result.teams)) {
        await saveTeam(t, eventId);
      }
      for (const m of Object.values(result.eventMembers)) {
        await saveEventMember(eventId, m);
      }
      for (const s of result.submissions) {
        await setDoc(submissionDocRef(eventId, s.id), s);
      }
      for (const p of Object.values(result.teamProgress)) {
        await saveTeamProgress(p, eventId);
      }
      await syncLeaderboardSummary(eventId);
      setLegacySubsText('');
      setLegacySubsFileName('');
      addToast({
        type: 'success',
        title: 'Legacy Submissions Imported',
        message: `Imported ${result.submissions.length} submissions, ${Object.keys(result.teams).length} teams, and ${Object.keys(result.legacyUsers).length} historical player stubs.`,
      });
    } catch (err: any) {
      log.error('Legacy submissions import failed:', err);
      addToast({ type: 'error', title: 'Import Failed', message: err?.message || 'Error importing submissions.' });
    } finally {
      setIsImportingSubs(false);
    }
  };

  const readFileIntoSetter = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (v: string) => void,
    setFileName: (name: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setter(content);
      setFileName(`${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`);
      addToast({
        type: 'info',
        title: 'File Loaded Into Form',
        message: `"${file.name}" is ready — click the import button below to apply and save.`,
        duration: 3500,
      });
    };
    reader.onerror = () => {
      addToast({
        type: 'error',
        title: 'File Read Failed',
        message: `Could not read "${file.name}".`,
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div style={{ padding: '1.25rem', maxWidth: '1600px', margin: '0 auto', width: '100%' }}>
      {/* Top Header */}
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
            <Sliders size={22} color="var(--accent-primary)" />
            <h1 style={{ fontSize: '1.35rem', margin: 0 }}>Board Designer & Event Setup</h1>
            <span className="badge badge-unlocked">{eventMeta?.status || 'active'}</span>
            {isArchived && <span className="badge badge-locked">Read-Only</span>}
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.85rem' }}>
            Configure multi-event settings, rules, tiles, Level 1/3 styles, and legacy imports.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '4px', backgroundColor: 'var(--bg-surface-elevated)', padding: '4px', borderRadius: '8px' }}>
            {(
              [
                { id: 'rules', label: 'Event Rules', icon: <Settings size={14} /> },
                { id: 'tiles', label: 'Tile Editor', icon: <Layers size={14} /> },
                { id: 'styles', label: 'Tile Status', icon: <Palette size={14} /> },
                { id: 'export', label: 'Import / Export', icon: <Download size={14} /> },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '0.45rem 0.85rem', fontSize: '0.84rem' }}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <span
            className={`badge ${
              syncStatus === 'saved'
                ? 'badge-verified'
                : syncStatus === 'saving'
                ? 'badge-partially-complete'
                : 'badge-unlocked'
            }`}
          >
            {syncStatus === 'saved' && <CheckCircle2 size={12} />}
            {syncStatus === 'saving' && <RefreshCw size={12} />}
            {syncStatus === 'unsaved' && <Clock size={12} />}
            <span>{syncStatus === 'saved' ? 'All Synced' : syncStatus === 'saving' ? 'Saving...' : 'Unsaved'}</span>
          </span>

          <button type="button" className="btn btn-secondary" onClick={handleSaveNow} disabled={!isLoaded}>
            <Database size={14} color="#10b981" />
            <span>Save Now</span>
          </button>
        </div>
      </div>

      {/* Main Split Layout */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(350px, 470px) 1fr',
          gap: '1.25rem',
          alignItems: 'start',
        }}
      >
        {/* Left Settings Panel */}
        <div>
          {/* TAB 1: EVENT RULES & MULTI-EVENT */}
          {activeTab === 'rules' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {siteAdmin && (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CalendarPlus size={16} color="var(--accent-primary)" />
                    <span>Multi-Event Manager (Site Admin)</span>
                  </h2>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <select
                      className="input"
                      style={{ flex: 1, minWidth: '140px' }}
                      value={eventMeta?.status || 'active'}
                      onChange={(e) => handleEventStatusChange(e.target.value as EventStatus)}
                    >
                      <option value="draft">Draft</option>
                      <option value="active">Active</option>
                      <option value="archived">Archived (Read-Only)</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={defaultSiteEventId === eventId}
                      onClick={async () => {
                        await setActiveEventId(eventId, config.pageTitle);
                        addToast({ type: 'success', title: 'Site Default Event Updated', message: `Default landing event is now "${config.pageTitle}".` });
                      }}
                    >
                      <Archive size={14} />
                      <span>{defaultSiteEventId === eventId ? 'Default Event' : 'Set Site Default'}</span>
                    </button>
                  </div>
                  <form onSubmit={handleCreateEvent} style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      className="input"
                      placeholder="New event ID (e.g. summer_2026)"
                      value={newEventId}
                      onChange={(e) => setNewEventId(e.target.value)}
                      style={{ flex: '1 1 130px' }}
                    />
                    <input
                      type="text"
                      className="input"
                      placeholder="Event Title"
                      value={newEventTitle}
                      onChange={(e) => setNewEventTitle(e.target.value)}
                      style={{ flex: '1 1 150px' }}
                    />
                    <button type="submit" className="btn btn-primary" disabled={isCreatingEvent}>
                      <Plus size={14} />
                      <span>Create</span>
                    </button>
                  </form>
                </div>
              )}

              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Event Rules & Configuration</h2>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Event Title
                  </label>
                  <input
                    type="text"
                    className="input"
                    disabled={isArchived}
                    value={config.pageTitle || ''}
                    onChange={(e) => {
                      pushHistorySnapshot();
                      updateLocalConfig({ pageTitle: e.target.value });
                      triggerDebouncedSave();
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Clan / Organization Name
                  </label>
                  <input
                    type="text"
                    className="input"
                    disabled={isArchived}
                    value={config.organizationName || ''}
                    onChange={(e) => {
                      pushHistorySnapshot();
                      updateLocalConfig({ organizationName: e.target.value });
                      triggerDebouncedSave();
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Board Background Image URL
                  </label>
                  <input
                    type="text"
                    className="input"
                    disabled={isArchived}
                    value={config.boardImageUrl || ''}
                    placeholder="https://i.postimg.cc/..."
                    onChange={(e) => {
                      pushHistorySnapshot();
                      updateLocalConfig({ boardImageUrl: e.target.value || null });
                      triggerDebouncedSave();
                    }}
                  />
                  {imageDims && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      <span>
                        <ImageIcon size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                        Image: {imageDims.width}×{imageDims.height}px
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '2px 8px', fontSize: '0.74rem' }}
                        onClick={handleMatchImageAspect}
                      >
                        Match Canvas Aspect Ratio
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      Virtual Width (px)
                    </label>
                    <input
                      type="number"
                      className="input"
                      disabled={isArchived}
                      value={config.virtualWidth || 3000}
                      onChange={(e) => {
                        pushHistorySnapshot();
                        updateLocalConfig({ virtualWidth: Number(e.target.value) });
                        triggerDebouncedSave();
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      Virtual Height (px)
                    </label>
                    <input
                      type="number"
                      className="input"
                      disabled={isArchived}
                      value={config.virtualHeight || 2000}
                      onChange={(e) => {
                        pushHistorySnapshot();
                        updateLocalConfig({ virtualHeight: Number(e.target.value) });
                        triggerDebouncedSave();
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      Event Start Time
                    </label>
                    <input
                      type="datetime-local"
                      className="input"
                      disabled={isArchived}
                      value={toDateTimeLocalString(config.startTime)}
                      onChange={(e) => {
                        pushHistorySnapshot();
                        updateLocalConfig({
                          startTime: e.target.value ? new Date(e.target.value).getTime() : null,
                        });
                        triggerDebouncedSave();
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      Event End Time
                    </label>
                    <input
                      type="datetime-local"
                      className="input"
                      disabled={isArchived}
                      value={toDateTimeLocalString(config.endTime)}
                      onChange={(e) => {
                        pushHistorySnapshot();
                        updateLocalConfig({
                          endTime: e.target.value ? new Date(e.target.value).getTime() : null,
                        });
                        triggerDebouncedSave();
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Board Visibility
                  </label>
                  <select
                    className="input"
                    disabled={isArchived}
                    value={config.boardVisibility}
                    onChange={(e) => {
                      pushHistorySnapshot();
                      updateLocalConfig({ boardVisibility: e.target.value as 'public' | 'private' });
                      triggerDebouncedSave();
                    }}
                  >
                    <option value="public">Public (All teams visible)</option>
                    <option value="private">Private (Teams only see own progress)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Evidence Label
                  </label>
                  <input
                    type="text"
                    className="input"
                    disabled={isArchived}
                    value={config.evidenceFieldLabel || 'Evidence links:'}
                    onChange={(e) => {
                      pushHistorySnapshot();
                      updateLocalConfig({ evidenceFieldLabel: e.target.value });
                      triggerDebouncedSave();
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Welcome Announcement
                  </label>
                  <textarea
                    className="input"
                    rows={2}
                    disabled={isArchived}
                    value={config.welcomeMessage || ''}
                    onChange={(e) => {
                      pushHistorySnapshot();
                      updateLocalConfig({ welcomeMessage: e.target.value || null });
                      triggerDebouncedSave();
                    }}
                  />
                </div>

                {/* Gameplay Toggles */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    padding: '12px',
                    backgroundColor: 'var(--bg-surface-elevated)',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {(
                    [
                      {
                        key: 'setupModeEnabled',
                        label: 'Setup Mode Enabled',
                        desc: 'Hides board and scoreboard from non-moderators',
                      },
                      {
                        key: 'censorTilesBeforeEvent',
                        label: 'Censor Tiles Before Event',
                        desc: 'Shows board layout while masking tile names & criteria',
                      },
                      {
                        key: 'scoreOnVerifiedOnly',
                        label: 'Score On Verified Only',
                        desc: 'Only count points after moderator verification',
                      },
                      {
                        key: 'unlockOnVerifiedOnly',
                        label: 'Unlock Prerequisites On Verified Only',
                        desc: 'Require mod verification before unlocking downstream tiles',
                      },
                      {
                        key: 'enableOverviewPage',
                        label: 'Enable Scoreboard / Overview',
                        desc: 'Allows public/team viewing of the Scoreboard page',
                      },
                      {
                        key: 'showTileNames',
                        label: 'Show Tile Names by Default',
                        desc: 'Draws text labels on tiles',
                      },
                      {
                        key: 'promptForDisplayNameOnLogin',
                        label: 'Prompt for RSN on First Login',
                        desc: 'Asks new Discord users to set an optional RSN override',
                      },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        cursor: 'pointer',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{item.label}</div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{item.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        disabled={isArchived}
                        checked={Boolean(config[item.key])}
                        onChange={(e) => {
                          pushHistorySnapshot();
                          updateLocalConfig({ [item.key]: e.target.checked });
                          triggerDebouncedSave();
                        }}
                        style={{ width: '18px', height: '18px' }}
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TILE EDITOR */}
          {activeTab === 'tiles' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isArchived}
                    onClick={handleAddTile}
                  >
                    <Plus size={15} />
                    <span>Add Tile</span>
                  </button>

                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-icon"
                      disabled={historyLength.past === 0}
                      onClick={handleUndo}
                      title="Undo (Ctrl+Z)"
                    >
                      <Undo2 size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-icon"
                      disabled={historyLength.future === 0}
                      onClick={handleRedo}
                      title="Redo (Ctrl+Y)"
                    >
                      <Redo2 size={15} />
                    </button>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Active Tile ({tileOrder.length} total)
                  </label>
                  <select
                    className="input"
                    value={selectedTileId}
                    onChange={(e) => setSelectedTileId(e.target.value)}
                  >
                    {tileOrder.map((id) => (
                      <option key={id} value={id}>
                        #{id} — {tiles[id]?.name || 'Unnamed'} ({tiles[id]?.points || 0} pts)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {activeTile ? (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {/* Tile ID Rename + Points */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: '8px', alignItems: 'end' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                        Tile ID
                      </label>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <input
                          type="text"
                          className="input"
                          disabled={isArchived}
                          value={renameIdInput}
                          onChange={(e) => setRenameIdInput(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={isArchived || renameIdInput.trim() === activeTile.id}
                          onClick={handleRenameTileId}
                          style={{ padding: '0.4rem 0.6rem', fontSize: '0.75rem' }}
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                        Points
                      </label>
                      <input
                        type="number"
                        className="input"
                        disabled={isArchived}
                        value={activeTile.points}
                        onChange={(e) => handleUpdateTile('points', Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                      Challenge Name
                    </label>
                    <input
                      type="text"
                      className="input"
                      disabled={isArchived}
                      value={activeTile.name}
                      onChange={(e) => handleUpdateTile('name', e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                        Category
                      </label>
                      <select
                        className="input"
                        disabled={isArchived}
                        value={activeTile.category || 'general'}
                        onChange={(e) => handleUpdateTile('category', e.target.value)}
                      >
                        <option value="pvm">PvM / Bossing</option>
                        <option value="skilling">Skilling</option>
                        <option value="clues">Clue Scrolls</option>
                        <option value="minigame">Minigames</option>
                        <option value="general">General</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                        Difficulty Tier
                      </label>
                      <select
                        className="input"
                        disabled={isArchived}
                        value={activeTile.tier || 'medium'}
                        onChange={(e) => handleUpdateTile('tier', e.target.value)}
                      >
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                        <option value="elite">Elite</option>
                        <option value="master">Master</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                      Description & Rules
                    </label>
                    <textarea
                      className="input"
                      rows={2}
                      disabled={isArchived}
                      value={activeTile.description}
                      onChange={(e) => handleUpdateTile('description', e.target.value)}
                    />
                  </div>

                  {/* Valid Shape Selector */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      Tile Shape
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                      {(
                        [
                          { id: 'hexagon', label: 'Hexagon' },
                          { id: 'rectangle', label: 'Rectangle' },
                          { id: 'diamond', label: 'Diamond' },
                          { id: 'triangle', label: '▲ Tri Up' },
                          { id: 'triangle-down', label: '▼ Tri Down' },
                          { id: 'circle', label: 'Circle' },
                        ] as { id: TileShape; label: string }[]
                      ).map((sh) => (
                        <button
                          key={sh.id}
                          type="button"
                          disabled={isArchived}
                          className={`btn ${activeTile.shape === sh.id ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ padding: '5px 4px', fontSize: '0.74rem' }}
                          onClick={() => handleUpdateTile('shape', sh.id)}
                        >
                          {sh.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Position & Size */}
                  <div
                    style={{
                      padding: '10px',
                      backgroundColor: 'var(--bg-surface-elevated)',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Position & Dimensions</span>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-icon"
                          disabled={isArchived}
                          onClick={() =>
                            handleUpdateTile({
                              bounds: {
                                ...activeTile.bounds,
                                x: Math.round(activeTile.bounds.x / 20) * 20,
                                y: Math.round(activeTile.bounds.y / 20) * 20,
                              },
                            })
                          }
                          title="Snap to 20px Grid"
                        >
                          <Grid size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-icon"
                          disabled={isArchived}
                          onClick={() =>
                            handleUpdateTile({
                              bounds: {
                                ...activeTile.bounds,
                                x: Math.round((config.virtualWidth - activeTile.bounds.width) / 2),
                                y: Math.round((config.virtualHeight - activeTile.bounds.height) / 2),
                              },
                            })
                          }
                          title="Center Tile"
                        >
                          <Compass size={13} />
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          X ({((activeTile.bounds.x / config.virtualWidth) * 100).toFixed(1)}%)
                        </span>
                        <input
                          type="number"
                          className="input"
                          disabled={isArchived}
                          value={activeTile.bounds.x}
                          onChange={(e) =>
                            handleUpdateTile({ bounds: { ...activeTile.bounds, x: Number(e.target.value) } })
                          }
                        />
                      </div>
                      <div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          Y ({((activeTile.bounds.y / config.virtualHeight) * 100).toFixed(1)}%)
                        </span>
                        <input
                          type="number"
                          className="input"
                          disabled={isArchived}
                          value={activeTile.bounds.y}
                          onChange={(e) =>
                            handleUpdateTile({ bounds: { ...activeTile.bounds, y: Number(e.target.value) } })
                          }
                        />
                      </div>
                      <div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Width</span>
                        <input
                          type="number"
                          className="input"
                          disabled={isArchived}
                          value={activeTile.bounds.width}
                          onChange={(e) =>
                            handleUpdateTile({ bounds: { ...activeTile.bounds, width: Number(e.target.value) } })
                          }
                        />
                      </div>
                      <div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Height</span>
                        <input
                          type="number"
                          className="input"
                          disabled={isArchived}
                          value={activeTile.bounds.height}
                          onChange={(e) =>
                            handleUpdateTile({ bounds: { ...activeTile.bounds, height: Number(e.target.value) } })
                          }
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-secondary" style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => handleNudge('x', -10)}>← 10</button>
                      <button type="button" className="btn btn-secondary" style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => handleNudge('x', 10)}>10 →</button>
                      <button type="button" className="btn btn-secondary" style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => handleNudge('y', -10)}>↑ 10</button>
                      <button type="button" className="btn btn-secondary" style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => handleNudge('y', 10)}>↓ 10</button>
                    </div>
                  </div>

                  {/* Prerequisites Editor */}
                  <div
                    style={{
                      padding: '10px',
                      backgroundColor: 'var(--bg-surface-elevated)',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Prerequisites (OR / AND)</span>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                        disabled={isArchived}
                        onClick={handleAddNewOrGroup}
                      >
                        + OR Group
                      </button>
                    </div>

                    {currentPrereqGroups.length === 0 ? (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        No prerequisites (unlocked from start).
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {currentPrereqGroups.map((group, gIdx) => (
                          <div
                            key={gIdx}
                            style={{
                              padding: '6px 8px',
                              borderRadius: '6px',
                              backgroundColor: 'rgba(0,0,0,0.2)',
                              border: '1px dashed var(--border-subtle)',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                              <span style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
                                {gIdx === 0 ? 'ALL of:' : 'OR ALL of:'}
                              </span>
                              <select
                                className="input"
                                style={{ width: 'auto', padding: '2px 6px', fontSize: '0.7rem' }}
                                disabled={isArchived}
                                value=""
                                onChange={(e) => {
                                  if (e.target.value) handleAddPrereqToGroup(gIdx, e.target.value);
                                }}
                              >
                                <option value="">+ Tile</option>
                                {tileOrder
                                  .filter((id) => id !== activeTile.id && !group.includes(id))
                                  .map((id) => (
                                    <option key={id} value={id}>
                                      #{id} - {tiles[id]?.name || 'Unnamed'}
                                    </option>
                                  ))}
                              </select>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {group.map((reqId) => (
                                <span key={reqId} className="badge badge-submitted" style={{ fontSize: '0.7rem' }}>
                                  #{reqId}
                                  <button
                                    type="button"
                                    onClick={() => handleRemovePrereqFromGroup(gIdx, reqId)}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                                  >
                                    <X size={11} />
                                  </button>
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Level 3 Per-Tile Visual Overrides Drawer */}
                  <div
                    style={{
                      padding: '10px',
                      backgroundColor: 'var(--bg-surface-elevated)',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                      Level 3: Per-Tile Visual Overrides
                    </span>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                      <select
                        className="input"
                        style={{ fontSize: '0.76rem' }}
                        value={newOverrideStatus}
                        onChange={(e) => setNewOverrideStatus(e.target.value)}
                      >
                        <option value="__ALL__">All Statuses</option>
                        {OVERRIDE_STATUSES.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      <select
                        className="input"
                        style={{ fontSize: '0.76rem' }}
                        value={newOverrideProp}
                        onChange={(e) => setNewOverrideProp(e.target.value)}
                      >
                        {OVERRIDE_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input
                        type="text"
                        className="input"
                        style={{ fontSize: '0.78rem' }}
                        placeholder="Value (e.g. #ffd700, 0.7, true, https://...)"
                        value={newOverrideVal}
                        onChange={(e) => setNewOverrideVal(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={isArchived}
                        onClick={handleAddTileOverride}
                      >
                        Set
                      </button>
                    </div>

                    {activeTile.overrides && Object.keys(activeTile.overrides).length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '140px', overflowY: 'auto' }}>
                        {Object.entries(activeTile.overrides).map(([stKey, props]) =>
                          Object.entries((props || {}) as Record<string, unknown>).map(([pKey, pVal]) => (
                            <div
                              key={`${stKey}_${pKey}`}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '4px 8px',
                                borderRadius: '4px',
                                backgroundColor: 'rgba(0,0,0,0.2)',
                                fontSize: '0.74rem',
                              }}
                            >
                              <span>
                                <strong>{stKey}</strong>.{pKey} = <code>{String(pVal)}</code>
                              </span>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                style={{ padding: '2px', color: 'var(--danger)' }}
                                onClick={() => handleRemoveTileOverride(stKey, pKey)}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* Duplicate & Delete */}
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1 }}
                      disabled={isArchived}
                      onClick={handleDuplicateTile}
                    >
                      <Copy size={14} />
                      <span>Duplicate</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={isArchived}
                      onClick={handleDeleteTile}
                    >
                      <Trash2 size={14} />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem 1rem' }}>
                  Select a tile on the canvas or click Add Tile.
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LEVEL 1 GLOBAL STATUS STYLES */}
          {activeTab === 'styles' && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Level 1: Global Tile Status Styles</h2>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {(
                  ['verified', 'submitted', 'partially_complete', 'needs_action', 'unlocked', 'locked'] as TileProgressStatus[]
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`btn ${activeStyleStatus === st ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ padding: '4px 10px', fontSize: '0.76rem', textTransform: 'capitalize' }}
                    onClick={() => setActiveStyleStatus(st)}
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  padding: '1.25rem',
                  background: 'radial-gradient(ellipse at center, #1e293b 0%, #0f172a 100%)',
                  borderRadius: '10px',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <svg width="220" height="180" viewBox="0 0 260 220" style={{ overflow: 'visible' }}>
                  <SvgTile
                    tile={{
                      id: '00001',
                      docId: '00001',
                      name: 'Sample Tile',
                      description: '',
                      points: 10,
                      shape: normalizeShapeName(activeStyleDef.shape, 'rectangle'),
                      polygonPoints: [],
                      bounds: { x: 0, y: 0, width: 260, height: 220 },
                      rotation: 0,
                      prerequisites: [],
                      overrides: null,
                      iconUrl: null,
                      wikiUrl: null,
                      tier: 'hard',
                      category: 'pvm',
                      isCensored: false,
                      customStyles: null,
                    }}
                    status={activeStyleStatus}
                    eventConfig={config}
                    labelDisplayMode="name"
                  />
                </svg>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <span style={{ fontSize: '0.76rem', display: 'block', marginBottom: '4px' }}>
                    Status Default Shape
                  </span>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <select
                      className="input"
                      style={{ flex: 1, minWidth: '130px' }}
                      disabled={isArchived}
                      value={normalizeShapeName(activeStyleDef.shape, 'rectangle')}
                      onChange={(e) => handleUpdateStatusStyle({ shape: e.target.value as TileShape })}
                    >
                      <option value="rectangle">Rectangle</option>
                      <option value="hexagon">Hexagon</option>
                      <option value="triangle">Triangle (Up)</option>
                      <option value="triangle-down">Triangle (Down)</option>
                      <option value="diamond">Diamond</option>
                      <option value="circle">Circle / Ellipse</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.74rem', padding: '0.4rem 0.65rem' }}
                      disabled={isArchived}
                      onClick={() =>
                        handleApplyShapeToAll(normalizeShapeName(activeStyleDef.shape, 'rectangle'))
                      }
                      title="Set all 6 status styles and every tile on the board to this shape"
                    >
                      Apply to All Tiles
                    </button>
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                    <span>Fill Color & Opacity</span>
                    <strong>{Math.round((activeStyleDef.opacity ?? 0.4) * 100)}%</strong>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="color"
                      disabled={isArchived}
                      value={activeStyleDef.color || '#000000'}
                      onChange={(e) => handleUpdateStatusStyle({ color: e.target.value })}
                    />
                    <input
                      type="range"
                      disabled={isArchived}
                      min={0}
                      max={1}
                      step={0.05}
                      value={activeStyleDef.opacity ?? 0.4}
                      onChange={(e) => handleUpdateStatusStyle({ opacity: Number(e.target.value) })}
                      style={{ flex: 1 }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                    <span>Border Color & Width</span>
                    <strong>{activeStyleDef.borderWidth ?? 0}px</strong>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="color"
                      disabled={isArchived}
                      value={activeStyleDef.borderColor === 'transparent' ? '#ffffff' : activeStyleDef.borderColor || '#ffffff'}
                      onChange={(e) => handleUpdateStatusStyle({ borderColor: e.target.value })}
                    />
                    <input
                      type="range"
                      disabled={isArchived}
                      min={0}
                      max={10}
                      value={activeStyleDef.borderWidth ?? 0}
                      onChange={(e) => handleUpdateStatusStyle({ borderWidth: Number(e.target.value) })}
                      style={{ flex: 1 }}
                    />
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem' }}>
                  <input
                    type="checkbox"
                    disabled={isArchived}
                    checked={activeStyleDef.useStampByDefault ?? false}
                    onChange={(e) => handleUpdateStatusStyle({ useStampByDefault: e.target.checked })}
                  />
                  <span>Use Stamp Image</span>
                </label>

                {activeStyleDef.useStampByDefault && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <input
                      type="text"
                      className="input"
                      disabled={isArchived}
                      placeholder="Stamp URL"
                      value={activeStyleDef.stampImageUrl || ''}
                      onChange={(e) => handleUpdateStatusStyle({ stampImageUrl: e.target.value || null })}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <div>
                        <span style={{ fontSize: '0.72rem' }}>Scale ({activeStyleDef.stampScale}x)</span>
                        <input
                          type="range"
                          disabled={isArchived}
                          min={0.2}
                          max={2}
                          step={0.05}
                          value={activeStyleDef.stampScale ?? 1}
                          onChange={(e) => handleUpdateStatusStyle({ stampScale: Number(e.target.value) })}
                          style={{ width: '100%' }}
                        />
                      </div>
                      <div>
                        <span style={{ fontSize: '0.72rem' }}>Position</span>
                        <select
                          className="input"
                          disabled={isArchived}
                          value={activeStyleDef.stampPosition || 'center'}
                          onChange={(e) => handleUpdateStatusStyle({ stampPosition: e.target.value })}
                        >
                          <option value="center">Center</option>
                          <option value="top-left">Top Left</option>
                          <option value="top-right">Top Right</option>
                          <option value="bottom-left">Bottom Left</option>
                          <option value="bottom-right">Bottom Right</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: IMPORT / EXPORT & LEGACY MIGRATION */}
          {activeTab === 'export' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="card">
                <h2 style={{ fontSize: '1.05rem', marginBottom: '0.75rem' }}>Quick Starter & 2.0 JSON</h2>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isArchived}
                    onClick={() => {
                      pushHistorySnapshot();
                      loadStarterTemplate();
                      triggerDebouncedSave();
                    }}
                  >
                    <Sparkles size={14} />
                    <span>Load 6-Tile Starter</span>
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleExportJson}>
                    <Download size={14} />
                    <span>Export 2.0 JSON</span>
                  </button>
                </div>
                <input
                  type="file"
                  accept=".json"
                  style={{ marginBottom: '6px', fontSize: '0.8rem' }}
                  onChange={(e) => readFileIntoSetter(e, setImportJsonText, setJsonFileName)}
                />
                {jsonFileName && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--success)', marginBottom: '6px' }}>
                    Loaded: {jsonFileName} — click &quot;Load 2.0 JSON&quot; below to apply.
                  </div>
                )}
                <textarea
                  className="input"
                  rows={3}
                  placeholder="Paste 2.0 JSON (or Legacy 1.0 JSON — auto-detected)..."
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  style={{ marginBottom: '6px' }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: '100%' }}
                  disabled={isArchived || isImportingBoard}
                  onClick={handleImportJson}
                >
                  <Upload size={14} />
                  <span>{isImportingBoard ? 'Importing & Saving...' : 'Load 2.0 JSON'}</span>
                </button>
              </div>

              <div className="card">
                <h2 style={{ fontSize: '1.05rem', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <FileCode size={16} color="#f59e0b" />
                  <span>Legacy 1.0 Config JSON / Tiles CSV</span>
                </h2>
                <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                  Step 1: Choose a legacy <code>config.json</code> or <code>tiles.csv</code> file (or paste below), then click Convert &amp; Load.
                </p>
                <input
                  type="file"
                  accept=".json,.csv"
                  style={{ marginBottom: '6px', fontSize: '0.8rem' }}
                  onChange={(e) => readFileIntoSetter(e, setLegacyBoardText, setLegacyBoardFileName)}
                />
                {legacyBoardFileName && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--success)', marginBottom: '6px' }}>
                    Loaded: {legacyBoardFileName} — ready to convert &amp; save.
                  </div>
                )}
                <textarea
                  className="input"
                  rows={4}
                  placeholder="Paste legacy config JSON or tiles CSV..."
                  value={legacyBoardText}
                  onChange={(e) => setLegacyBoardText(e.target.value)}
                  style={{ marginBottom: '8px', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={isArchived || isImportingBoard}
                  onClick={handleMigrateLegacyBoard}
                >
                  <Upload size={14} />
                  <span>{isImportingBoard ? 'Converting & Saving...' : 'Convert & Load Legacy Board / Config'}</span>
                </button>
              </div>

              <div className="card">
                <h2 style={{ fontSize: '1.05rem', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <FileCode size={16} color="#10b981" />
                  <span>Legacy 1.0 Submissions CSV / JSON</span>
                </h2>
                <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                  Imports submissions, creates teams, and generates unclaimable <code>legacy_*</code> player stubs.
                </p>
                <input
                  type="file"
                  accept=".csv,.json"
                  style={{ marginBottom: '6px', fontSize: '0.8rem' }}
                  onChange={(e) => readFileIntoSetter(e, setLegacySubsText, setLegacySubsFileName)}
                />
                {legacySubsFileName && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--success)', marginBottom: '6px' }}>
                    Loaded: {legacySubsFileName} — ready to import.
                  </div>
                )}
                <textarea
                  className="input"
                  rows={3}
                  placeholder="Paste legacy submissions CSV or JSON..."
                  value={legacySubsText}
                  onChange={(e) => setLegacySubsText(e.target.value)}
                  style={{ marginBottom: '8px', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={isArchived || isImportingSubs}
                  onClick={handleMigrateLegacySubmissions}
                >
                  <Upload size={14} />
                  <span>{isImportingSubs ? 'Importing...' : 'Import Legacy Submissions into Event'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Side: Live Interactive Designer Canvas */}
        <div>
          <div
            className="card"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 12px',
              marginBottom: '10px',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Preview:</span>
              {(['default', 'unlocked', 'verified', 'submitted', 'needs_action', 'locked'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`btn ${previewStatus === st ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ padding: '3px 8px', fontSize: '0.74rem', textTransform: 'capitalize' }}
                  onClick={() => setPreviewStatus(st)}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <select
                className="input"
                style={{ width: 'auto', padding: '3px 6px', fontSize: '0.75rem' }}
                value={labelMode}
                onChange={(e) => setLabelMode(e.target.value as TileLabelMode)}
              >
                <option value="both">ID + Name</option>
                <option value="id">IDs Only</option>
                <option value="name">Names Only</option>
                <option value="none">Hidden</option>
              </select>

              <button
                type="button"
                className={`btn ${prereqVisMode !== 'hide' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                onClick={() =>
                  setPrereqVisMode((m) => (m === 'hide' ? 'selected' : m === 'selected' ? 'all' : 'hide'))
                }
              >
                <Link size={13} />
                <span>Lines: {prereqVisMode}</span>
              </button>

              <button
                type="button"
                className={`btn ${isTileDragLocked ? 'btn-secondary' : 'btn-primary'}`}
                style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                disabled={isArchived}
                onClick={() => setIsTileDragLocked((v) => !v)}
              >
                {isTileDragLocked ? <Lock size={13} /> : <Unlock size={13} />}
                <span>{isTileDragLocked ? 'Drag Locked' : 'Drag Unlocked'}</span>
              </button>
            </div>
          </div>

          <VirtualCanvas
            virtualWidth={config.virtualWidth || 3000}
            virtualHeight={config.virtualHeight || 2000}
            backgroundImageUrl={config.boardImageUrl}
            onImageDimensions={setImageDims}
            onCanvasPointerMove={handleCanvasPointerMove}
            onCanvasPointerUp={handleCanvasPointerUp}
          >
            {prereqLines.map((line, idx) => (
              <line
                key={`prereq_${idx}`}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke="#38bdf8"
                strokeWidth={3}
                strokeDasharray="8 6"
                strokeOpacity={0.85}
                style={{ pointerEvents: 'none' }}
              />
            ))}

            {tileOrder.map((id) => {
              const tile = tiles[id];
              if (!tile) return null;
              const renderedStatus: TileProgressStatus =
                previewStatus !== 'default'
                  ? previewStatus
                  : selectedTileId === tile.id
                  ? 'unlocked'
                  : 'locked';

              return (
                <SvgTile
                  key={tile.id}
                  tile={tile}
                  status={renderedStatus}
                  eventConfig={config}
                  isSelected={selectedTileId === tile.id}
                  isEditable={!isTileDragLocked && !isArchived}
                  labelDisplayMode={labelMode}
                  onClick={(t) => {
                    setSelectedTileId(t.id);
                    if (activeTab !== 'tiles') setActiveTab('tiles');
                  }}
                  onDragStart={handleTileDragStart}
                  onResizeStart={handleTileResizeStart}
                />
              );
            })}
          </VirtualCanvas>
        </div>
      </div>
    </div>
  );
};
