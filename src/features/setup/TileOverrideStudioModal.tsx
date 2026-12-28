import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Layers,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { SvgTile } from '../../components/board/SvgTile';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { getTileBoardId, resolveEventBoards } from '../../domain/conditions';
import {
  CANONICAL_TILE_STATUSES,
  STAMP_POSITION_OPTIONS,
  STYLE_EDITOR_STATUS_ORDER,
  TILE_STATUS_META,
  countTileOverrides,
  getStatusStyleDefinition,
  mergeTileOverrides,
  normalizeShapeName,
  normalizeTileOverridesMap,
  parseTileOverridesJson,
  serializeTileOverrides,
  type CanonicalTileStatus,
  type TileOverridesMap,
} from '../../domain/tileStyle';
import { useUIStore } from '../../stores/uiStore';
import type { EventConfig, TileDefinition, TileShape } from '../../types';

export type TileOverrideDrawer = 'copy_from' | 'import' | 'bulk' | null;

export interface TileOverrideStudioModalProps {
  isOpen: boolean;
  initialDrawer?: TileOverrideDrawer;
  tile: TileDefinition;
  config: EventConfig;
  allTiles: Record<string, TileDefinition>;
  allTileOrder: string[];
  isReadOnly: boolean;
  onClose: () => void;
  onSaveOverrides: (overrides: TileOverridesMap | null) => void;
  onApplyBulk: (
    tileIds: string[],
    overrides: TileOverridesMap | null,
    mode: 'replace' | 'merge'
  ) => void;
}

const PREVIEW_BOUNDS = { x: 0, y: 0, width: 220, height: 184 };
const FILM_BOUNDS = { x: 0, y: 0, width: 120, height: 100 };

const EXAMPLE_BOUNTY_GOLD: TileOverridesMap = {
  locked: { borderColor: '#fbbf24', borderWidth: 4, hoverBorderColor: '#fde047', hoverBorderWidth: 6 },
  unlocked: { color: '#f59e0b', opacity: 0.2, borderColor: '#fbbf24', borderWidth: 4, hoverBorderColor: '#fde047', hoverBorderWidth: 6 },
  partially_complete: { borderColor: '#fbbf24', borderWidth: 4, hoverBorderColor: '#fde047', hoverBorderWidth: 6 },
  submitted: { borderColor: '#fbbf24', borderWidth: 4, hoverBorderColor: '#fde047', hoverBorderWidth: 6 },
  needs_action: { borderColor: '#fbbf24', borderWidth: 4, hoverBorderColor: '#fde047', hoverBorderWidth: 6 },
  verified: { color: '#fbbf24', opacity: 0.42, borderColor: '#fde047', borderWidth: 4.5, hoverBorderColor: '#fef08a', hoverBorderWidth: 6 },
};

const EXAMPLE_BOSS_CRIMSON: TileOverridesMap = {
  locked: { borderColor: '#ef4444', borderWidth: 4, hoverBorderColor: '#fca5a5', hoverBorderWidth: 6 },
  unlocked: { color: '#7f1d1d', opacity: 0.28, borderColor: '#ef4444', borderWidth: 4, hoverBorderColor: '#fca5a5', hoverBorderWidth: 6 },
  partially_complete: { borderColor: '#ef4444', borderWidth: 4, hoverBorderColor: '#fca5a5', hoverBorderWidth: 6 },
  submitted: { borderColor: '#ef4444', borderWidth: 4, hoverBorderColor: '#fca5a5', hoverBorderWidth: 6 },
  needs_action: { borderColor: '#dc2626', borderWidth: 4.5, hoverBorderColor: '#fca5a5', hoverBorderWidth: 6 },
  verified: { color: '#991b1b', opacity: 0.45, borderColor: '#f87171', borderWidth: 4.5, hoverBorderColor: '#fca5a5', hoverBorderWidth: 6 },
};

function toSafeColorInputHex(raw: string | undefined | null, fallback = '#000000'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
}

export const TileOverrideStudioModal: React.FC<TileOverrideStudioModalProps> = ({
  isOpen,
  initialDrawer = null,
  tile,
  config,
  allTiles,
  allTileOrder,
  isReadOnly,
  onClose,
  onSaveOverrides,
  onApplyBulk,
}) => {
  const addToast = useUIStore((s) => s.addToast);

  const [draftOverrides, setDraftOverrides] = useState<TileOverridesMap>(() =>
    normalizeTileOverridesMap(tile.overrides) ?? {}
  );
  const [activeStatus, setActiveStatus] = useState<CanonicalTileStatus>('unlocked');
  const [simulateHover, setSimulateHover] = useState<boolean>(false);
  const [activeDrawer, setActiveDrawer] = useState<TileOverrideDrawer>(initialDrawer);

  // Copy From Tile drawer state
  const [copyFromSearch, setCopyFromSearch] = useState('');
  const [copyFromBoard, setCopyFromBoard] = useState<string>('all');

  // Import JSON drawer state
  const [importText, setImportText] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');

  const boards = useMemo(
    () => resolveEventBoards(config.boards, config.boardTitle || 'Main Board'),
    [config.boards, config.boardTitle]
  );
  const defaultBoardId = boards[0]?.id;
  const boardTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of boards) {
      map.set(b.id, b.title || b.id);
    }
    return map;
  }, [boards]);
  const isMultiBoard = boards.length > 1;

  // Bulk Apply drawer state
  const currentBoardId = useMemo(() => getTileBoardId(tile, defaultBoardId), [tile, defaultBoardId]);
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkBoard, setBulkBoard] = useState<string>(currentBoardId);
  const [bulkFilter, setBulkFilter] = useState<'all' | 'bonus' | 'has_ov' | 'no_ov'>('all');
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);
  const [bulkMode, setBulkMode] = useState<'replace' | 'merge'>('replace');

  // Reset local draft whenever the modal opens for a tile
  useEffect(() => {
    if (!isOpen) return;
    const normalized = normalizeTileOverridesMap(tile.overrides) ?? {};
    setDraftOverrides(normalized);
    const firstOverridden = STYLE_EDITOR_STATUS_ORDER.find(
      (st) => normalized[st] && Object.keys(normalized[st]).length > 0
    );
    setActiveStatus(firstOverridden ?? 'unlocked');
    setSimulateHover(false);
    setActiveDrawer(initialDrawer ?? null);
    setImportText('');
    setBulkSearch('');
    setBulkBoard(currentBoardId);
    setBulkFilter('all');
    setBulkSelectedIds([]);
    setCopyFromSearch('');
    setCopyFromBoard('all');
  }, [isOpen, tile.id, tile.overrides, initialDrawer, currentBoardId]);

  const orderedAllTiles = useMemo(() => {
    const seen = new Set<string>();
    const list: TileDefinition[] = [];
    for (const id of allTileOrder) {
      const t = allTiles[id];
      if (!t || seen.has(id)) continue;
      seen.add(id);
      list.push(t);
    }
    for (const [id, t] of Object.entries(allTiles)) {
      if (!seen.has(id)) list.push(t);
    }
    return list;
  }, [allTileOrder, allTiles]);

  const copyFromCandidates = useMemo(() => {
    const q = copyFromSearch.trim().toLowerCase();
    return orderedAllTiles.filter((t) => {
      if (t.id === tile.id) return false;
      if (countTileOverrides(t.overrides) === 0) return false;
      const bId = getTileBoardId(t, defaultBoardId);
      if (copyFromBoard !== 'all' && bId !== copyFromBoard) return false;
      if (q) {
        const bTitle = boardTitleById.get(bId) || bId;
        if (!`${t.id} ${t.name} ${bTitle}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [orderedAllTiles, tile.id, defaultBoardId, copyFromBoard, copyFromSearch, boardTitleById]);

  const bulkScopeTotal = useMemo(() => {
    return orderedAllTiles.filter((t) => {
      if (t.id === tile.id) return false;
      if (bulkBoard !== 'all' && getTileBoardId(t, defaultBoardId) !== bulkBoard) return false;
      return true;
    }).length;
  }, [orderedAllTiles, tile.id, bulkBoard, defaultBoardId]);

  const bulkCandidates = useMemo(() => {
    const q = bulkSearch.trim().toLowerCase();
    return orderedAllTiles.filter((t) => {
      if (t.id === tile.id) return false;
      const bId = getTileBoardId(t, defaultBoardId);
      if (bulkBoard !== 'all' && bId !== bulkBoard) return false;
      const ovCount = countTileOverrides(t.overrides);
      if (bulkFilter === 'bonus' && !t.isBonusTile) return false;
      if (bulkFilter === 'has_ov' && ovCount === 0) return false;
      if (bulkFilter === 'no_ov' && ovCount > 0) return false;
      if (q) {
        const bTitle = boardTitleById.get(bId) || bId;
        if (!`${t.id} ${t.name} ${bTitle}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [orderedAllTiles, tile.id, defaultBoardId, bulkBoard, bulkFilter, bulkSearch, boardTitleById]);

  const parsedImport = useMemo(
    () => (importText.trim() ? parseTileOverridesJson(importText) : null),
    [importText]
  );

  const totalOverrideCount = useMemo(() => countTileOverrides(draftOverrides), [draftOverrides]);
  const serializedJson = useMemo(() => serializeTileOverrides(draftOverrides), [draftOverrides]);

  const baseTilePreview = useMemo<TileDefinition>(
    () => ({ ...tile, bounds: PREVIEW_BOUNDS, rotation: 0, overrides: null }),
    [tile]
  );
  const overrideTilePreview = useMemo<TileDefinition>(
    () => ({
      ...tile,
      bounds: PREVIEW_BOUNDS,
      rotation: 0,
      overrides: Object.keys(draftOverrides).length > 0 ? draftOverrides : null,
    }),
    [tile, draftOverrides]
  );
  const filmTilePreview = useMemo<TileDefinition>(
    () => ({
      ...tile,
      bounds: FILM_BOUNDS,
      rotation: 0,
      overrides: Object.keys(draftOverrides).length > 0 ? draftOverrides : null,
    }),
    [tile, draftOverrides]
  );

  const level1Style = useMemo(
    () => getStatusStyleDefinition(activeStatus, config),
    [activeStatus, config]
  );
  const statusOverride = draftOverrides[activeStatus] || {};
  const statusOverrideCount = Object.keys(statusOverride).length;

  const isPropOverridden = (prop: string): boolean =>
    Object.prototype.hasOwnProperty.call(statusOverride, prop) &&
    statusOverride[prop] !== undefined &&
    statusOverride[prop] !== null;

  const getEffectiveVal = <T,>(prop: string, fallback: T): T =>
    isPropOverridden(prop) ? (statusOverride[prop] as T) : fallback;

  const setOverrideProp = (prop: string, value: unknown) => {
    setDraftOverrides((prev) => ({
      ...prev,
      [activeStatus]: {
        ...(prev[activeStatus] || {}),
        [prop]: value,
      },
    }));
  };

  const resetOverrideProp = (prop: string) => {
    setDraftOverrides((prev) => {
      const current = prev[activeStatus];
      if (!current) return prev;
      const nextStatus = { ...current };
      delete nextStatus[prop];
      const next = { ...prev };
      if (Object.keys(nextStatus).length === 0) {
        delete next[activeStatus];
      } else {
        next[activeStatus] = nextStatus;
      }
      return next;
    });
  };

  const handleResetStatus = () => {
    setDraftOverrides((prev) => {
      if (!prev[activeStatus]) return prev;
      const next = { ...prev };
      delete next[activeStatus];
      return next;
    });
  };

  const handleApplyStatusToAll = () => {
    const src = draftOverrides[activeStatus];
    if (!src || Object.keys(src).length === 0) {
      addToast({
        type: 'info',
        title: 'Nothing to Copy',
        message: `No overrides set on ${TILE_STATUS_META[activeStatus].shortLabel} yet.`,
      });
      return;
    }
    setDraftOverrides(() => {
      const next: TileOverridesMap = {};
      for (const st of CANONICAL_TILE_STATUSES) {
        next[st] = { ...src };
      }
      return next;
    });
    addToast({
      type: 'success',
      title: 'Copied to All 6 Statuses',
      message: `Applied ${TILE_STATUS_META[activeStatus].shortLabel} overrides across all statuses.`,
    });
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializedJson);
      addToast({
        type: 'success',
        title: 'Overrides Copied',
        message: `Copied ${totalOverrideCount} override(s) as JSON.`,
      });
    } catch {
      addToast({
        type: 'warning',
        title: 'Copy Unavailable',
        message: 'Expand "Inspect JSON" below to copy manually.',
      });
    }
  };

  const handleApplyImport = () => {
    if (!parsedImport || !parsedImport.ok) return;
    setDraftOverrides((prev) => mergeTileOverrides(prev, parsedImport.overrides, importMode) ?? {});
    addToast({
      type: 'success',
      title: `Overrides Imported (${importMode})`,
      message:
        parsedImport.propCount > 0
          ? `Loaded ${parsedImport.propCount} property override(s) across ${parsedImport.statusCount} status(es).`
          : 'Cleared overrides.',
    });
    setActiveDrawer(null);
    setImportText('');
  };

  const toggleBulkId = (id: string) => {
    setBulkSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectVisibleBulk = () => {
    setBulkSelectedIds((prev) => {
      const next = new Set(prev);
      for (const t of bulkCandidates) next.add(t.id);
      return Array.from(next);
    });
  };

  const handleConfirmBulkApply = () => {
    if (bulkSelectedIds.length === 0 || isReadOnly) return;
    onApplyBulk(
      bulkSelectedIds,
      Object.keys(draftOverrides).length > 0 ? draftOverrides : null,
      bulkMode
    );
    addToast({
      type: 'success',
      title: 'Overrides Applied',
      message: `Updated ${bulkSelectedIds.length} tile${bulkSelectedIds.length === 1 ? '' : 's'} (${bulkMode}).`,
    });
    setActiveDrawer(null);
  };

  const effectiveFillColor = getEffectiveVal<string>('color', level1Style.color || '#000000');
  const effectiveOpacity = Number(getEffectiveVal<number>('opacity', level1Style.opacity ?? 0.4));
  const effectiveBorderColor = getEffectiveVal<string>(
    'borderColor',
    level1Style.borderColor || '#94a3b8'
  );
  const effectiveBorderWidth = Number(
    getEffectiveVal<number>('borderWidth', level1Style.borderWidth ?? 2)
  );
  const effectiveHoverBorderColor = getEffectiveVal<string>(
    'hoverBorderColor',
    level1Style.hoverBorderColor || '#00b8d4'
  );
  const effectiveHoverBorderWidth = Number(
    getEffectiveVal<number>('hoverBorderWidth', level1Style.hoverBorderWidth ?? 4)
  );
  const effectiveShape = normalizeShapeName(
    getEffectiveVal<string>(
      'shape',
      (tile.shape && tile.shape !== 'rectangle' ? tile.shape : null) ||
        level1Style.shape ||
        'rectangle'
    ),
    'rectangle'
  );
  const effectiveUseStamp = Boolean(
    getEffectiveVal<boolean>('useStampByDefault', level1Style.useStampByDefault ?? false)
  );
  const effectiveStampUrl = getEffectiveVal<string>(
    'stampImageUrl',
    level1Style.stampImageUrl ?? ''
  );
  const effectiveStampScale = Number(
    getEffectiveVal<number>('stampScale', level1Style.stampScale ?? 1)
  );
  const effectiveStampRotation = Number(
    getEffectiveVal<number>('stampRotation', level1Style.stampRotation ?? 0)
  );
  const effectiveStampPosition = getEffectiveVal<string>(
    'stampPosition',
    level1Style.stampPosition || 'center'
  );

  const renderPropRow = (prop: string, label: string, body: React.ReactNode) => {
    const overridden = isPropOverridden(prop);
    return (
      <div className={`tov-prop-row${overridden ? ' is-overridden' : ''}`}>
        <div className="tov-prop-head">
          <span>{label}</span>
          <span className="tov-prop-head-right">
            <span className={`badge ${overridden ? 'badge-partially-complete' : 'badge-locked'}`}>
              {overridden ? 'Overridden' : 'Inherited'}
            </span>
            {overridden && !isReadOnly && (
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '1px 6px', fontSize: '0.68rem' }}
                onClick={() => resetOverrideProp(prop)}
              >
                <RotateCcw size={11} />
                <span>Reset</span>
              </button>
            )}
          </span>
        </div>
        {body}
      </div>
    );
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="1060px"
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span>Tile Visual Override Studio</span>
          <span className="badge badge-unlocked">
            {tile.id}
            {tile.name ? `: ${tile.name}` : ''}
          </span>
          {tile.isBonusTile && <span className="badge badge-partially-complete">Bonus Tile</span>}
          <span className={`badge ${totalOverrideCount > 0 ? 'badge-partially-complete' : 'badge-locked'}`}>
            {totalOverrideCount} override{totalOverrideCount === 1 ? '' : 's'}
          </span>
        </span>
      }
      subtitle="Only properties marked Overridden are saved to this tile; everything else inherits Level 1 global styles."
    >
      <div className="tov-shell">
        {/* Top Toolbar: Examples + Copy/Import/Bulk */}
        <div className="tov-toolbar">
          <div className="tov-toolbar-group">
            <span className="tov-toolbar-label">Examples</span>
            <button
              type="button"
              className="btn btn-secondary tov-btn-sm"
              disabled={isReadOnly}
              onClick={() => setDraftOverrides(structuredClone(EXAMPLE_BOUNTY_GOLD))}
            >
              <Sparkles size={12} />
              <span>Daily Bounty (Gold)</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary tov-btn-sm"
              disabled={isReadOnly}
              onClick={() => setDraftOverrides(structuredClone(EXAMPLE_BOSS_CRIMSON))}
            >
              <span>Boss Tile (Crimson)</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost tov-btn-sm"
              disabled={isReadOnly || totalOverrideCount === 0}
              style={{ color: 'var(--danger)' }}
              onClick={() => setDraftOverrides({})}
            >
              Clear All
            </button>
          </div>

          <div className="tov-toolbar-group">
            <button
              type="button"
              className={`btn tov-btn-sm ${activeDrawer === 'copy_from' ? 'btn-primary' : 'btn-secondary'}`}
              disabled={isReadOnly}
              onClick={() => setActiveDrawer((d) => (d === 'copy_from' ? null : 'copy_from'))}
            >
              <Search size={12} />
              <span>Copy From Tile…</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary tov-btn-sm"
              onClick={() => void handleCopyJson()}
            >
              <Copy size={12} />
              <span>Copy JSON</span>
            </button>
            <button
              type="button"
              className={`btn tov-btn-sm ${activeDrawer === 'import' ? 'btn-primary' : 'btn-secondary'}`}
              disabled={isReadOnly}
              onClick={() => setActiveDrawer((d) => (d === 'import' ? null : 'import'))}
            >
              <Upload size={12} />
              <span>Import / Paste JSON</span>
            </button>
            <button
              type="button"
              className={`btn tov-btn-sm ${activeDrawer === 'bulk' ? 'btn-primary' : 'btn-primary'}`}
              disabled={isReadOnly}
              onClick={() => setActiveDrawer((d) => (d === 'bulk' ? null : 'bulk'))}
            >
              <Layers size={12} />
              <span>Apply to Other Tiles…</span>
            </button>
          </div>
        </div>

        {/* Drawer: Searchable Copy From Tile */}
        {activeDrawer === 'copy_from' && (
          <div className="tov-drawer">
            <div className="tov-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.84rem' }}>Copy Overrides From Existing Tile</strong>
                <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                  {copyFromCandidates.length} tile(s) with overrides
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost tov-btn-sm"
                onClick={() => setActiveDrawer(null)}
              >
                <X size={13} />
                <span>Dismiss</span>
              </button>
            </div>

            <div className="tov-picker-toolbar">
              <input
                type="search"
                className="input"
                aria-label="Search tiles with overrides"
                placeholder="Search tiles with overrides (ID, name, or board)..."
                value={copyFromSearch}
                onChange={(e) => setCopyFromSearch(e.target.value)}
              />
              {isMultiBoard && (
                <select
                  className="input"
                  style={{ width: 'auto', minWidth: '170px' }}
                  aria-label="Filter source board"
                  value={copyFromBoard}
                  onChange={(e) => setCopyFromBoard(e.target.value)}
                >
                  <option value="all">All Boards</option>
                  {boards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.id === currentBoardId ? `Current: ${b.title || b.id}` : b.title || b.id}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="tov-picker-list">
              {copyFromCandidates.length === 0 ? (
                <div style={{ padding: '14px', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  No other tiles with overrides match your search.
                </div>
              ) : (
                copyFromCandidates.map((cand) => {
                  const bId = getTileBoardId(cand, defaultBoardId);
                  const ovCount = countTileOverrides(cand.overrides);
                  return (
                    <div key={cand.id} className="tov-picker-row">
                      <span className="tov-picker-id">{cand.id}</span>
                      <span className="tov-picker-name">{cand.name || 'Unnamed Tile'}</span>
                      <span className="tov-picker-meta">
                        {isMultiBoard && (
                          <span className="badge badge-submitted">
                            {boardTitleById.get(bId) || bId}
                          </span>
                        )}
                        <span className="badge badge-partially-complete">{ovCount} ov</span>
                        <button
                          type="button"
                          className="btn btn-primary tov-btn-sm"
                          onClick={() => {
                            const next = normalizeTileOverridesMap(cand.overrides) ?? {};
                            setDraftOverrides(next);
                            setActiveDrawer(null);
                            addToast({
                              type: 'success',
                              title: 'Copied Tile Overrides',
                              message: `Loaded ${ovCount} override(s) from ${cand.id}.`,
                            });
                          }}
                        >
                          Use
                        </button>
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Drawer: Import / Paste JSON */}
        {activeDrawer === 'import' && (
          <div className="tov-drawer">
            <div className="tov-drawer-head">
              <strong style={{ fontSize: '0.84rem' }}>Import / Paste Override JSON</strong>
              <button
                type="button"
                className="btn btn-ghost tov-btn-sm"
                onClick={() => setActiveDrawer(null)}
              >
                <X size={13} />
                <span>Dismiss</span>
              </button>
            </div>
            <textarea
              className="input"
              rows={5}
              spellCheck={false}
              aria-label="Tile overrides JSON"
              style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}
              placeholder='{ "unlocked": { "borderColor": "#fbbf24", "borderWidth": 4 } }'
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                {!parsedImport ? (
                  <>Accepts raw <code>tile.overrides</code> JSON or a <code>bingo-tile-overrides</code> snippet.</>
                ) : parsedImport.ok ? (
                  <span style={{ color: 'var(--status-verified-text)' }}>
                    <strong>Valid:</strong> {parsedImport.propCount} propert{parsedImport.propCount === 1 ? 'y' : 'ies'} across {parsedImport.statusCount} status(es)
                    {parsedImport.warnings.length > 0 ? ` (${parsedImport.warnings.length} ignored)` : ''}.
                  </span>
                ) : (
                  <span style={{ color: 'var(--status-rejected-text)' }}>{parsedImport.error}</span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="tov-import-mode"
                    style={{ accentColor: 'var(--accent-primary)' }}
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  Replace
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="tov-import-mode"
                    style={{ accentColor: 'var(--accent-primary)' }}
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                  />
                  Merge
                </label>
                <button
                  type="button"
                  className="btn btn-primary tov-btn-sm"
                  disabled={!parsedImport || !parsedImport.ok}
                  onClick={handleApplyImport}
                >
                  Apply JSON
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Drawer: Scalable Search-First Apply to Other Tiles */}
        {activeDrawer === 'bulk' && (
          <div className="tov-drawer">
            <div className="tov-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.84rem' }}>Apply Current Overrides to Other Tiles</strong>
                <span className="badge badge-locked">
                  {orderedAllTiles.length - 1} other tile(s)
                  {isMultiBoard ? ` across ${boards.length} boards` : ''}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost tov-btn-sm"
                onClick={() => setActiveDrawer(null)}
              >
                <X size={13} />
                <span>Dismiss</span>
              </button>
            </div>

            <div className="tov-picker-toolbar">
              <input
                type="search"
                className="input"
                aria-label="Search target tiles"
                placeholder="Search by tile ID or name..."
                value={bulkSearch}
                onChange={(e) => setBulkSearch(e.target.value)}
              />
              {isMultiBoard && (
                <select
                  className="input"
                  style={{ width: 'auto', minWidth: '185px' }}
                  aria-label="Filter target board"
                  value={bulkBoard}
                  onChange={(e) => setBulkBoard(e.target.value)}
                >
                  <option value={currentBoardId}>
                    Current: {boardTitleById.get(currentBoardId) || currentBoardId}
                  </option>
                  <option value="all">All Boards ({orderedAllTiles.length - 1})</option>
                  {boards
                    .filter((b) => b.id !== currentBoardId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title || b.id}
                      </option>
                    ))}
                </select>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'bonus', label: 'Bonus Only' },
                    { id: 'has_ov', label: 'Has Overrides' },
                    { id: 'no_ov', label: 'No Overrides' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={bulkFilter === pill.id}
                    className={`ev-chip${bulkFilter === pill.id ? ' is-selected' : ''}`}
                    onClick={() => setBulkFilter(pill.id)}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                  Showing {bulkCandidates.length} of {bulkScopeTotal} tiles
                </span>
                <button
                  type="button"
                  className="btn btn-secondary tov-btn-sm"
                  disabled={bulkCandidates.length === 0}
                  onClick={handleSelectVisibleBulk}
                >
                  Select Visible
                </button>
                <button
                  type="button"
                  className="btn btn-ghost tov-btn-sm"
                  disabled={bulkSelectedIds.length === 0}
                  onClick={() => setBulkSelectedIds([])}
                >
                  Clear Selected
                </button>
              </div>
            </div>

            <div className="tov-picker-list">
              {bulkCandidates.length === 0 ? (
                <div style={{ padding: '14px', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  No tiles match your search/filter.
                </div>
              ) : (
                bulkCandidates.map((cand) => {
                  const checked = bulkSelectedIds.includes(cand.id);
                  const ovCount = countTileOverrides(cand.overrides);
                  const bId = getTileBoardId(cand, defaultBoardId);
                  return (
                    <label key={cand.id} className={`tov-picker-row${checked ? ' is-selected' : ''}`}>
                      <input
                        type="checkbox"
                        style={{ accentColor: 'var(--accent-primary)' }}
                        checked={checked}
                        onChange={() => toggleBulkId(cand.id)}
                      />
                      <span className="tov-picker-id">{cand.id}</span>
                      <span className="tov-picker-name">{cand.name || 'Unnamed Tile'}</span>
                      <span className="tov-picker-meta">
                        {cand.isBonusTile && (
                          <span className="badge badge-partially-complete">Bonus</span>
                        )}
                        {ovCount > 0 && <span className="badge badge-locked">{ovCount} ov</span>}
                        {isMultiBoard && (
                          <span className="badge badge-submitted">
                            {boardTitleById.get(bId) || bId}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="tov-selected-bar">
              {bulkSelectedIds.length === 0 ? (
                <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                  No tiles selected yet. Search above and check tiles (or click{' '}
                  <strong>Select Visible</strong>).
                </span>
              ) : (
                <>
                  <strong style={{ fontSize: '0.72rem' }}>
                    Selected ({bulkSelectedIds.length}):
                  </strong>
                  {bulkSelectedIds.map((id) => (
                    <span key={id} className="tov-sel-chip">
                      <span>{id}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${id}`}
                        onClick={() => toggleBulkId(id)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '0.75rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="tov-bulk-mode"
                    style={{ accentColor: 'var(--accent-primary)' }}
                    checked={bulkMode === 'replace'}
                    onChange={() => setBulkMode('replace')}
                  />
                  Replace target overrides
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="tov-bulk-mode"
                    style={{ accentColor: 'var(--accent-primary)' }}
                    checked={bulkMode === 'merge'}
                    onChange={() => setBulkMode('merge')}
                  />
                  Merge into target overrides
                </label>
              </div>
              <button
                type="button"
                className="btn btn-primary tov-btn-sm"
                disabled={bulkSelectedIds.length === 0}
                onClick={handleConfirmBulkApply}
              >
                Apply to {bulkSelectedIds.length} Selected Tile
                {bulkSelectedIds.length === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        )}

        {/* Main Split: Side-by-Side Preview Left, Controls Right */}
        <div className="tov-body">
          <div className="tov-preview-pane">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>
                  Previewing: {TILE_STATUS_META[activeStatus].label}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  Live side-by-side comparison against your Level 1 global defaults.
                </div>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  style={{ accentColor: 'var(--accent-primary)' }}
                  checked={simulateHover}
                  onChange={(e) => setSimulateHover(e.target.checked)}
                />
                Simulate Hover
              </label>
            </div>

            <div className="tov-compare-grid">
              <div className="tov-compare-box">
                <div className="tov-compare-head">
                  <span>Without Override</span>
                  <span style={{ opacity: 0.72, fontWeight: 500 }}>Level 1 Base</span>
                </div>
                <div className="tov-compare-stage">
                  <svg width="176" height="148" viewBox="0 0 220 184" style={{ overflow: 'visible' }}>
                    <SvgTile
                      tile={baseTilePreview}
                      status={activeStatus}
                      eventConfig={config}
                      forceHover={simulateHover}
                      allowLockedClick
                      labelDisplayMode="name"
                    />
                  </svg>
                </div>
                <div className="tov-compare-foot">
                  <span>Global default style</span>
                  <code>{normalizeShapeName(level1Style.shape || tile.shape, 'rectangle')}</code>
                </div>
              </div>

              <div className="tov-compare-box tov-compare-box--accent">
                <div className="tov-compare-head">
                  <span>With Override</span>
                  <span className={`badge ${statusOverrideCount > 0 ? 'badge-partially-complete' : 'badge-locked'}`}>
                    {statusOverrideCount > 0 ? `${statusOverrideCount} changed` : 'Same as base'}
                  </span>
                </div>
                <div className="tov-compare-stage">
                  <svg width="176" height="148" viewBox="0 0 220 184" style={{ overflow: 'visible' }}>
                    <SvgTile
                      tile={overrideTilePreview}
                      status={activeStatus}
                      eventConfig={config}
                      forceHover={simulateHover}
                      allowLockedClick
                      labelDisplayMode="name"
                    />
                  </svg>
                </div>
                <div className="tov-compare-foot">
                  <span>
                    {statusOverrideCount} propert{statusOverrideCount === 1 ? 'y' : 'ies'} changed
                  </span>
                  <code>{effectiveShape}</code>
                </div>
              </div>
            </div>

            {/* All 6 Statuses Filmstrip */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span className="tov-toolbar-label" style={{ padding: 0 }}>
                  All 6 Statuses (click to edit)
                </span>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                  Amber dot = has override
                </span>
              </div>
              <div className="tov-filmstrip">
                {STYLE_EDITOR_STATUS_ORDER.map((st) => {
                  const hasOv = Boolean(draftOverrides[st] && Object.keys(draftOverrides[st]).length > 0);
                  return (
                    <button
                      key={st}
                      type="button"
                      className={`tov-film-card${st === activeStatus ? ' is-active' : ''}`}
                      onClick={() => setActiveStatus(st)}
                    >
                      {hasOv && <span className="tov-ov-dot" title="Has overrides" />}
                      <svg
                        width="64"
                        height="54"
                        viewBox="0 0 120 100"
                        style={{ overflow: 'visible', pointerEvents: 'none' }}
                      >
                        <SvgTile
                          tile={filmTilePreview}
                          status={st}
                          eventConfig={config}
                          forceHover={simulateHover}
                          labelDisplayMode="none"
                          showPointsBadgeOverride={false}
                        />
                      </svg>
                      <span>{TILE_STATUS_META[st].shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <details style={{ fontSize: '0.74rem' }}>
              <summary style={{ cursor: 'pointer', color: 'var(--text-secondary)', fontWeight: 600 }}>
                Inspect Serialized <code>tile.overrides</code> JSON
              </summary>
              <pre className="tov-json-pre">{serializedJson}</pre>
            </details>
          </div>

          {/* Right Controls Pane */}
          <div className="tov-controls-pane">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
              {STYLE_EDITOR_STATUS_ORDER.map((st) => {
                const hasOv = Boolean(draftOverrides[st] && Object.keys(draftOverrides[st]).length > 0);
                return (
                  <button
                    key={st}
                    type="button"
                    className={`btn tov-btn-sm ${st === activeStatus ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setActiveStatus(st)}
                  >
                    <span>{TILE_STATUS_META[st].shortLabel}</span>
                    {hasOv && <span className="tov-tab-dot" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', paddingBottom: '6px', borderBottom: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Editing: <strong>{TILE_STATUS_META[activeStatus].label}</strong>
              </span>
              <div style={{ display: 'flex', gap: '5px' }}>
                <button
                  type="button"
                  className="btn btn-secondary tov-btn-sm"
                  disabled={isReadOnly || statusOverrideCount === 0}
                  onClick={handleApplyStatusToAll}
                >
                  Apply to All 6
                </button>
                <button
                  type="button"
                  className="btn btn-ghost tov-btn-sm"
                  style={{ color: 'var(--danger)' }}
                  disabled={isReadOnly || statusOverrideCount === 0}
                  onClick={handleResetStatus}
                >
                  Reset Status
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {renderPropRow(
                'color',
                'Fill Color',
                <div className="tov-inline-row">
                  <input
                    type="color"
                    disabled={isReadOnly}
                    aria-label="Fill color picker"
                    value={toSafeColorInputHex(effectiveFillColor)}
                    onChange={(e) => setOverrideProp('color', e.target.value)}
                  />
                  <input
                    type="text"
                    className="input"
                    disabled={isReadOnly}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-label="Fill color value"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: '0.76rem' }}
                    value={effectiveFillColor}
                    onChange={(e) => setOverrideProp('color', e.target.value)}
                  />
                </div>
              )}

              {renderPropRow(
                'opacity',
                `Fill Opacity (${Math.round(effectiveOpacity * 100)}%)`,
                <input
                  type="range"
                  disabled={isReadOnly}
                  min={0}
                  max={1}
                  step={0.05}
                  value={Number.isFinite(effectiveOpacity) ? effectiveOpacity : 0.4}
                  onChange={(e) => setOverrideProp('opacity', Number(e.target.value))}
                  style={{ accentColor: 'var(--accent-primary)', width: '100%' }}
                />
              )}

              {renderPropRow(
                'borderColor',
                'Border Color',
                <div className="tov-inline-row">
                  <input
                    type="color"
                    disabled={isReadOnly}
                    aria-label="Border color picker"
                    value={toSafeColorInputHex(effectiveBorderColor, '#94a3b8')}
                    onChange={(e) => setOverrideProp('borderColor', e.target.value)}
                  />
                  <input
                    type="text"
                    className="input"
                    disabled={isReadOnly}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-label="Border color value"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: '0.76rem' }}
                    value={effectiveBorderColor}
                    onChange={(e) => setOverrideProp('borderColor', e.target.value)}
                  />
                </div>
              )}

              {renderPropRow(
                'borderWidth',
                `Border Width (${effectiveBorderWidth}px)`,
                <input
                  type="range"
                  disabled={isReadOnly}
                  min={0}
                  max={10}
                  step={0.5}
                  value={Number.isFinite(effectiveBorderWidth) ? effectiveBorderWidth : 2}
                  onChange={(e) => setOverrideProp('borderWidth', Number(e.target.value))}
                  style={{ accentColor: 'var(--accent-primary)', width: '100%' }}
                />
              )}

              {renderPropRow(
                'hoverBorderColor',
                'Hover Border Color & Width',
                <div className="tov-inline-row">
                  <input
                    type="color"
                    disabled={isReadOnly}
                    aria-label="Hover border color picker"
                    value={toSafeColorInputHex(effectiveHoverBorderColor, '#00b8d4')}
                    onChange={(e) => setOverrideProp('hoverBorderColor', e.target.value)}
                  />
                  <input
                    type="range"
                    disabled={isReadOnly}
                    min={1}
                    max={10}
                    step={0.5}
                    aria-label="Hover border width"
                    value={Number.isFinite(effectiveHoverBorderWidth) ? effectiveHoverBorderWidth : 4}
                    onChange={(e) => setOverrideProp('hoverBorderWidth', Number(e.target.value))}
                    style={{ accentColor: 'var(--accent-primary)', flex: 1 }}
                  />
                  <code style={{ fontSize: '0.72rem' }}>{effectiveHoverBorderWidth}px</code>
                  {isPropOverridden('hoverBorderWidth') && !isReadOnly && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '1px 5px', fontSize: '0.68rem' }}
                      onClick={() => resetOverrideProp('hoverBorderWidth')}
                      title="Reset hover border width"
                    >
                      <RotateCcw size={11} />
                    </button>
                  )}
                </div>
              )}

              {renderPropRow(
                'shape',
                'Shape Override',
                <select
                  className="input"
                  disabled={isReadOnly}
                  aria-label="Shape override"
                  value={effectiveShape}
                  onChange={(e) => setOverrideProp('shape', e.target.value as TileShape)}
                >
                  <option value="rectangle">Rectangle</option>
                  <option value="hexagon">Hexagon</option>
                  <option value="triangle">Triangle (Up)</option>
                  <option value="triangle-down">Triangle (Down)</option>
                  <option value="diamond">Diamond</option>
                  <option value="circle">Circle / Ellipse</option>
                </select>
              )}

              {renderPropRow(
                'useStampByDefault',
                'Stamp Image Override',
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '0.79rem', cursor: isReadOnly ? 'not-allowed' : 'pointer' }}>
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      style={{ accentColor: 'var(--accent-primary)' }}
                      checked={effectiveUseStamp}
                      onChange={(e) => setOverrideProp('useStampByDefault', e.target.checked)}
                    />
                    <span>Use Stamp Image</span>
                  </label>

                  {effectiveUseStamp && (
                    <>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <input
                          type="text"
                          className="input"
                          disabled={isReadOnly}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          aria-label="Stamp image URL"
                          placeholder="Stamp URL (https://i.postimg.cc/...)"
                          value={effectiveStampUrl}
                          onChange={(e) => setOverrideProp('stampImageUrl', e.target.value)}
                        />
                        {isPropOverridden('stampImageUrl') && !isReadOnly && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title="Reset stamp URL"
                            onClick={() => resetOverrideProp('stampImageUrl')}
                          >
                            <RotateCcw size={12} />
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                            <span>Scale ({Number.isFinite(effectiveStampScale) ? effectiveStampScale.toFixed(2) : '1.00'}x)</span>
                            {isPropOverridden('stampScale') && !isReadOnly && (
                              <button
                                type="button"
                                className="btn btn-ghost"
                                style={{ padding: '0 4px', fontSize: '0.66rem' }}
                                onClick={() => resetOverrideProp('stampScale')}
                              >
                                Reset
                              </button>
                            )}
                          </div>
                          <input
                            type="range"
                            disabled={isReadOnly}
                            min={0.2}
                            max={2}
                            step={0.05}
                            value={Number.isFinite(effectiveStampScale) ? effectiveStampScale : 1}
                            onChange={(e) => setOverrideProp('stampScale', Number(e.target.value))}
                            style={{ accentColor: 'var(--accent-primary)', width: '100%' }}
                          />
                        </div>

                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                            <span>Rotation ({Number.isFinite(effectiveStampRotation) ? effectiveStampRotation : 0}°)</span>
                            {isPropOverridden('stampRotation') && !isReadOnly && (
                              <button
                                type="button"
                                className="btn btn-ghost"
                                style={{ padding: '0 4px', fontSize: '0.66rem' }}
                                onClick={() => resetOverrideProp('stampRotation')}
                              >
                                Reset
                              </button>
                            )}
                          </div>
                          <input
                            type="range"
                            disabled={isReadOnly}
                            min={-180}
                            max={180}
                            step={5}
                            value={Number.isFinite(effectiveStampRotation) ? effectiveStampRotation : 0}
                            onChange={(e) => setOverrideProp('stampRotation', Number(e.target.value))}
                            style={{ accentColor: 'var(--accent-primary)', width: '100%' }}
                          />
                        </div>
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.71rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>
                          <span>Position</span>
                          {isPropOverridden('stampPosition') && !isReadOnly && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: '0 4px', fontSize: '0.66rem' }}
                              onClick={() => resetOverrideProp('stampPosition')}
                            >
                              Reset
                            </button>
                          )}
                        </div>
                        <select
                          className="input"
                          disabled={isReadOnly}
                          aria-label="Stamp position"
                          value={effectiveStampPosition}
                          onChange={(e) => setOverrideProp('stampPosition', e.target.value)}
                        >
                          {STAMP_POSITION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="tov-footer">
          <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
            Saves directly to <code>tile.overrides</code> (undo/redo compatible).
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={isReadOnly}
              onClick={() => {
                onSaveOverrides(Object.keys(draftOverrides).length > 0 ? draftOverrides : null);
                onClose();
              }}
            >
              <Check size={14} />
              <span>Done &amp; Save</span>
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};
