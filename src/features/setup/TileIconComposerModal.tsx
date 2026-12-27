import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  FlipHorizontal2,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { TileIdentityEmblem } from '../../components/board/TileIdentityEmblem';
import {
  autoArrangeTileIconLayers,
  computeNewLayerPosition,
  MAX_TILE_ICON_LAYERS,
  normalizeTileIconStamp,
  type TileIconArrangePreset,
} from '../../utils/tileIconStamp';
import {
  resolveDirectIconImageUrl,
  resolveOsrsWikiFileIcon,
  searchOsrsWikiIcons,
  type WikiFileResult,
  type WikiSearchItem,
} from '../../services/wikiLookup';
import type { TileIconFrame, TileIconLayer, TileIconStamp } from '../../types';

interface EditorLayer extends TileIconLayer {
  uid: string;
}

interface TileIconComposerModalProps {
  isOpen: boolean;
  tileLabel: string;
  initialStamp: TileIconStamp | null;
  onSave: (stamp: TileIconStamp | null) => void;
  onClose: () => void;
}

function makeUid(): string {
  return `tl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatBytes(n: number): string {
  if (!n || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export const TileIconComposerModal: React.FC<TileIconComposerModalProps> = ({
  isOpen,
  tileLabel,
  initialStamp,
  onSave,
  onClose,
}) => {
  const [sourceTab, setSourceTab] = useState<'search' | 'file' | 'direct'>('search');
  const [layers, setLayers] = useState<EditorLayer[]>([]);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [frame, setFrame] = useState<TileIconFrame>('badge');
  const [shadow, setShadow] = useState(true);

  // Wiki Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchStatus, setSearchStatus] = useState<string>(
    'Manual search only (cached locally to be kind to the OSRS Wiki).'
  );
  const [searchResults, setSearchResults] = useState<WikiSearchItem[]>([]);

  // Wiki File URL state
  const [fileInput, setFileInput] = useState('');
  const [fileWidth, setFileWidth] = useState<96 | 160 | 240>(160);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileStatus, setFileStatus] = useState<string>(
    'Paste an OSRS Wiki File: URL to fetch a scaled thumbnail.'
  );
  const [fileResult, setFileResult] = useState<WikiFileResult | null>(null);

  // Direct / Postimg / GIF URL state
  const [directUrl, setDirectUrl] = useState('');
  const [directLabel, setDirectLabel] = useState('');
  const [directLoading, setDirectLoading] = useState(false);
  const [directStatus, setDirectStatus] = useState<string>(
    'Supports PNG, WebP, GIF, APNG, and Postimg (auto-prefers low-res preview).'
  );

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const sourcePanelRef = useRef<HTMLDivElement | null>(null);
  const sessionIdRef = useRef(0);
  const searchReqIdRef = useRef(0);
  const fileReqIdRef = useRef(0);
  const directReqIdRef = useRef(0);

  useEffect(() => {
    sessionIdRef.current += 1;
    searchReqIdRef.current += 1;
    fileReqIdRef.current += 1;
    directReqIdRef.current += 1;
    setSearchLoading(false);
    setFileLoading(false);
    setDirectLoading(false);

    if (!isOpen) return;
    const normalized = normalizeTileIconStamp(initialStamp);
    if (normalized) {
      const hydrated = normalized.layers.map((l) => ({ ...l, uid: makeUid() }));
      setLayers(hydrated);
      setSelectedUid(hydrated[0]?.uid ?? null);
      setFrame(normalized.frame);
      setShadow(normalized.shadow);
    } else {
      setLayers([]);
      setSelectedUid(null);
      setFrame('badge');
      setShadow(true);
    }
    setSearchResults([]);
    setFileResult(null);
  }, [isOpen, initialStamp, tileLabel]);

  useEffect(() => {
    return () => {
      sessionIdRef.current += 1;
      searchReqIdRef.current += 1;
      fileReqIdRef.current += 1;
      directReqIdRef.current += 1;
    };
  }, []);

  const addLayer = (params: { url: string; label?: string }) => {
    setLayers((prev) => {
      if (prev.length >= MAX_TILE_ICON_LAYERS) return prev;
      const pos = computeNewLayerPosition(prev.length);
      const next: EditorLayer = {
        uid: makeUid(),
        url: params.url,
        ...(params.label ? { label: params.label.slice(0, 120) } : {}),
        x: pos.x,
        y: pos.y,
        scale: pos.scale,
        rotation: 0,
      };
      setSelectedUid(next.uid);
      return [...prev, next];
    });
  };

  const handleWikiSearch = async () => {
    if (searchQuery.trim().length < 2) {
      setSearchStatus('Type at least 2 characters and press Search.');
      return;
    }
    const sessionId = sessionIdRef.current;
    const reqId = ++searchReqIdRef.current;
    setSearchLoading(true);
    setSearchStatus('Searching OSRS Wiki...');
    try {
      const res = await searchOsrsWikiIcons(searchQuery);
      if (sessionIdRef.current !== sessionId || searchReqIdRef.current !== reqId) return;
      if (res.error) {
        setSearchStatus(res.error);
        setSearchResults([]);
      } else {
        setSearchResults(res.items);
        setSearchStatus(
          `${res.items.length} result(s) — ${res.cached ? 'loaded from cache' : 'fetched from OSRS Wiki & cached'}.`
        );
      }
    } finally {
      if (sessionIdRef.current === sessionId && searchReqIdRef.current === reqId) {
        setSearchLoading(false);
      }
    }
  };

  const handleResolveFile = async () => {
    const sessionId = sessionIdRef.current;
    const reqId = ++fileReqIdRef.current;
    setFileLoading(true);
    setFileStatus('Resolving scaled thumbnail...');
    try {
      const res = await resolveOsrsWikiFileIcon(fileInput, fileWidth);
      if (sessionIdRef.current !== sessionId || fileReqIdRef.current !== reqId) return;
      if (res.error || !res.file) {
        setFileStatus(res.error || 'Could not resolve Wiki file.');
        setFileResult(null);
      } else {
        setFileResult(res.file);
        const origSize = formatBytes(res.file.sizeBytes);
        setFileStatus(
          `Resolved (${res.cached ? 'cached' : 'fetched & cached'}): ${res.file.width}×${res.file.height}px${origSize ? ` (${origSize})` : ''} → ${res.file.thumbWidth}×${res.file.thumbHeight}px`
        );
        if (layers.length < MAX_TILE_ICON_LAYERS) {
          addLayer({ url: res.file.thumbUrl, label: res.file.label });
        }
      }
    } finally {
      if (sessionIdRef.current === sessionId && fileReqIdRef.current === reqId) {
        setFileLoading(false);
      }
    }
  };

  const handleAddDirect = async () => {
    const sessionId = sessionIdRef.current;
    const reqId = ++directReqIdRef.current;
    setDirectLoading(true);
    setDirectStatus('Validating image URL...');
    try {
      const res = await resolveDirectIconImageUrl(directUrl);
      if (sessionIdRef.current !== sessionId || directReqIdRef.current !== reqId) return;
      if (!res.url) {
        setDirectStatus(res.error || 'Invalid image URL.');
        return;
      }
      addLayer({ url: res.url, label: directLabel.trim() || 'Custom Image' });
      setDirectUrl('');
      setDirectLabel('');
      setDirectStatus(
        res.usedLowRes
          ? 'Added lightweight Postimg preview layer!'
          : 'Added custom layer!'
      );
    } finally {
      if (sessionIdRef.current === sessionId && directReqIdRef.current === reqId) {
        setDirectLoading(false);
      }
    }
  };

  const handleArrange = (preset: TileIconArrangePreset) => {
    setLayers((prev) => {
      const arranged = autoArrangeTileIconLayers(prev, preset);
      return prev.map((l, idx) => ({ ...arranged[idx], uid: l.uid }));
    });
  };

  const updateSelected = (patch: Partial<TileIconLayer>) => {
    if (!selectedUid) return;
    setLayers((prev) =>
      prev.map((l) => (l.uid === selectedUid ? { ...l, ...patch } : l))
    );
  };

  const moveLayer = (uid: string, direction: -1 | 1) => {
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.uid === uid);
      const target = idx + direction;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const duplicateLayer = (uid: string) => {
    setLayers((prev) => {
      if (prev.length >= MAX_TILE_ICON_LAYERS) return prev;
      const found = prev.find((l) => l.uid === uid);
      if (!found) return prev;
      const copy: EditorLayer = {
        ...found,
        uid: makeUid(),
        x: Math.min(90, found.x + 10),
        y: Math.min(90, found.y + 10),
      };
      setSelectedUid(copy.uid);
      return [...prev, copy];
    });
  };

  const removeLayer = (uid: string) => {
    setLayers((prev) => {
      const filtered = prev.filter((l) => l.uid !== uid);
      if (selectedUid === uid) {
        setSelectedUid(filtered[0]?.uid ?? null);
      }
      return filtered;
    });
  };

  const handleLayerPointerDown = (e: React.PointerEvent<HTMLDivElement>, layer: EditorLayer) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    setSelectedUid(layer.uid);
    const rect = canvas.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const originX = layer.x;
    const originY = layer.y;
    const node = e.currentTarget;
    try {
      node.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }

    const onMove = (me: PointerEvent) => {
      const dx = ((me.clientX - startX) / Math.max(1, rect.width)) * 100;
      const dy = ((me.clientY - startY) / Math.max(1, rect.height)) * 100;
      const nx = Math.round(Math.max(0, Math.min(100, originX + dx)));
      const ny = Math.round(Math.max(0, Math.min(100, originY + dy)));
      setLayers((prev) =>
        prev.map((l) => (l.uid === layer.uid ? { ...l, x: nx, y: ny } : l))
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const selectedIndex = layers.findIndex((l) => l.uid === selectedUid);
  const selectedLayer = selectedIndex >= 0 ? layers[selectedIndex] : null;

  const previewStamp: TileIconStamp | null = normalizeTileIconStamp({
    frame,
    shadow,
    layers: layers.map(({ uid: _uid, ...rest }) => rest),
  });

  const handleSave = () => {
    onSave(previewStamp);
    onClose();
  };

  const frameClass =
    frame === 'darkcircle'
      ? 'tile-identity-emblem--darkcircle'
      : frame === 'transparent'
        ? ''
        : 'tile-identity-emblem--badge';

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="960px"
      title={`Tile Identity Icon — ${tileLabel}`}
      subtitle="Optional player-facing emblem for the Tile Modal, Recent Activity feed, and tooltips (never forced onto the board artwork)."
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
          gap: '1rem',
          alignItems: 'start',
        }}
      >
        {/* Left: Source Picker */}
        <div
          ref={sourcePanelRef}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            padding: '0.85rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', gap: '4px' }}>
            {(
              [
                { id: 'search', label: 'Wiki Search' },
                { id: 'file', label: 'Wiki File URL' },
                { id: 'direct', label: 'Direct / GIF' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`btn ${sourceTab === tab.id ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1, padding: '5px 8px', fontSize: '0.74rem' }}
                onClick={() => setSourceTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {sourceTab === 'search' && (
            <>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. Vorkath, Twisted bow..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleWikiSearch();
                    }
                  }}
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={searchLoading}
                  onClick={() => void handleWikiSearch()}
                >
                  {searchLoading ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
                  <span>Search</span>
                </button>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{searchStatus}</div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '6px',
                  maxHeight: '260px',
                  overflowY: 'auto',
                }}
              >
                {searchResults.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    disabled={layers.length >= MAX_TILE_ICON_LAYERS}
                    onClick={() => addLayer({ url: item.thumbUrl, label: item.title })}
                    className="btn btn-secondary"
                    style={{
                      padding: '6px',
                      justifyContent: 'flex-start',
                      textAlign: 'left',
                      gap: '8px',
                    }}
                  >
                    <img
                      src={item.thumbUrl}
                      alt=""
                      loading="lazy"
                      style={{ width: '34px', height: '34px', objectFit: 'contain', flexShrink: 0 }}
                    />
                    <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                      <span
                        style={{
                          fontSize: '0.73rem',
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.title}
                      </span>
                      <span style={{ fontSize: '0.65rem', color: 'var(--accent-primary)' }}>
                        + Add Layer
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {sourceTab === 'file' && (
            <>
              <input
                type="url"
                className="input"
                placeholder="https://oldschool.runescape.wiki/w/File:..."
                value={fileInput}
                onChange={(e) => setFileInput(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <label style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  Scale:
                </label>
                <select
                  className="input"
                  value={fileWidth}
                  onChange={(e) => setFileWidth(Number(e.target.value) as 96 | 160 | 240)}
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.76rem' }}
                >
                  <option value={96}>96px</option>
                  <option value={160}>160px</option>
                  <option value={240}>240px</option>
                </select>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={fileLoading}
                  onClick={() => void handleResolveFile()}
                  style={{ marginLeft: 'auto' }}
                >
                  {fileLoading ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                  <span>Resolve &amp; Add</span>
                </button>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{fileStatus}</div>
              {fileResult && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '8px',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <img
                    src={fileResult.thumbUrl}
                    alt=""
                    style={{ width: '40px', height: '40px', objectFit: 'contain' }}
                  />
                  <span style={{ flex: 1, fontSize: '0.75rem', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {fileResult.label}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={layers.length >= MAX_TILE_ICON_LAYERS}
                    style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                    onClick={() => addLayer({ url: fileResult.thumbUrl, label: fileResult.label })}
                  >
                    + Add Again
                  </button>
                </div>
              )}
            </>
          )}

          {sourceTab === 'direct' && (
            <>
              <input
                type="url"
                className="input"
                placeholder="https://... (PNG, WebP, GIF, APNG, Postimg)"
                value={directUrl}
                onChange={(e) => setDirectUrl(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  className="input"
                  placeholder="Optional label"
                  value={directLabel}
                  onChange={(e) => setDirectLabel(e.target.value)}
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={directLoading || layers.length >= MAX_TILE_ICON_LAYERS}
                  onClick={() => void handleAddDirect()}
                >
                  {directLoading ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                  <span>Add Layer</span>
                </button>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{directStatus}</div>
            </>
          )}
        </div>

        {/* Right: Layered Composer & Live Previews */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <div
              ref={canvasRef}
              className={frameClass}
              style={{
                position: 'relative',
                width: '220px',
                height: '220px',
                borderRadius: frame === 'darkcircle' ? '50%' : '14px',
                border: '2px dashed var(--border-strong)',
                overflow: 'hidden',
                userSelect: 'none',
                touchAction: 'none',
                flexShrink: 0,
                backgroundColor: frame === 'transparent' ? 'rgba(148,163,184,0.08)' : undefined,
              }}
            >
              {layers.map((layer) => {
                const sizePct = Math.round(layer.scale * 100);
                const isSelected = layer.uid === selectedUid;
                return (
                  <div
                    key={layer.uid}
                    onPointerDown={(e) => handleLayerPointerDown(e, layer)}
                    style={{
                      position: 'absolute',
                      width: `${sizePct}%`,
                      height: `${sizePct}%`,
                      left: `${layer.x}%`,
                      top: `${layer.y}%`,
                      opacity: layer.opacity ?? 1,
                      transformOrigin: 'center center',
                      transform: `translate(-50%, -50%) rotate(${layer.rotation}deg) scaleX(${layer.flipX ? -1 : 1})`,
                      filter: shadow ? 'drop-shadow(0 2px 3px rgba(0,0,0,0.55))' : undefined,
                      outline: isSelected ? '2px dashed var(--accent-primary)' : undefined,
                      outlineOffset: '2px',
                      borderRadius: '6px',
                      cursor: 'grab',
                    }}
                  >
                    <img
                      src={layer.url}
                      alt={layer.label || ''}
                      draggable={false}
                      style={{ width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none', display: 'block' }}
                    />
                  </div>
                );
              })}
            </div>

            {/* Live compact previews */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
                <div style={{ textAlign: 'center', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  <TileIdentityEmblem stamp={previewStamp} size={64} />
                  <div>Modal 64px</div>
                </div>
                <div style={{ textAlign: 'center', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  <TileIdentityEmblem stamp={previewStamp} size={44} />
                  <div>Feed 44px</div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', fontSize: '0.74rem' }}>
                <select
                  className="input"
                  value={frame}
                  onChange={(e) => setFrame(e.target.value as TileIconFrame)}
                  style={{ width: 'auto', padding: '4px 6px', fontSize: '0.74rem' }}
                >
                  <option value="badge">Frame: Badge</option>
                  <option value="darkcircle">Frame: Dark Circle</option>
                  <option value="transparent">Frame: Transparent</option>
                </select>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-secondary)' }}>
                  <input type="checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} />
                  Shadow
                </label>
              </div>
            </div>
          </div>

          {/* Explicit auto-arrange presets */}
          <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Arrange:</span>
            {(
              [
                { id: 'single', label: 'Single' },
                { id: 'boss_drop', label: 'Boss + Drop' },
                { id: 'row', label: 'Row' },
                { id: 'grid', label: '2×2 Grid' },
                { id: 'fan', label: 'Fan' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={layers.length === 0}
                className="btn btn-secondary"
                style={{ padding: '3px 8px', fontSize: '0.71rem' }}
                onClick={() => handleArrange(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Layers list */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem' }}>
            <strong>Layers ({layers.length}/{MAX_TILE_ICON_LAYERS})</strong>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                disabled={layers.length < 2}
                style={{ width: '24px', height: '24px', padding: 0 }}
                onClick={() => {
                  const idx = Math.max(0, selectedIndex);
                  setSelectedUid(layers[(idx - 1 + layers.length) % layers.length]?.uid ?? null);
                }}
                title="Previous layer"
              >
                <ChevronLeft size={13} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                disabled={layers.length < 2}
                style={{ width: '24px', height: '24px', padding: 0 }}
                onClick={() => {
                  const idx = Math.max(0, selectedIndex);
                  setSelectedUid(layers[(idx + 1) % layers.length]?.uid ?? null);
                }}
                title="Next layer"
              >
                <ChevronRight size={13} />
              </button>
            </div>
          </div>

          {layers.length === 0 ? (
            <div
              style={{
                padding: '0.75rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px dashed var(--border-subtle)',
                textAlign: 'center',
                fontSize: '0.76rem',
                color: 'var(--text-muted)',
              }}
            >
              No layers yet — search the OSRS Wiki or paste an image link on the left.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '140px', overflowY: 'auto' }}>
              {[...layers].reverse().map((layer, revIdx) => {
                const realIdx = layers.length - 1 - revIdx;
                const isSelected = layer.uid === selectedUid;
                return (
                  <div
                    key={layer.uid}
                    onClick={() => setSelectedUid(layer.uid)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      border: `1px solid ${isSelected ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                      backgroundColor: isSelected ? 'rgba(56, 189, 248, 0.12)' : 'var(--bg-surface-elevated)',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                    }}
                  >
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      #{realIdx + 1}
                    </span>
                    <img src={layer.url} alt="" style={{ width: '22px', height: '22px', objectFit: 'contain' }} />
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
                      {layer.label || 'Layer'}
                    </span>
                    {isSelected && (
                      <span className="badge badge-unlocked" style={{ fontSize: '0.6rem', padding: '1px 5px' }}>
                        Editing
                      </span>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-icon"
                      disabled={realIdx === layers.length - 1}
                      style={{ width: '22px', height: '22px', padding: 0 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveLayer(layer.uid, 1);
                      }}
                      title="Bring forward"
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-icon"
                      disabled={realIdx === 0}
                      style={{ width: '22px', height: '22px', padding: 0 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveLayer(layer.uid, -1);
                      }}
                      title="Send backward"
                    >
                      <ArrowDown size={11} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-icon"
                      style={{ width: '22px', height: '22px', padding: 0, color: 'var(--danger)' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeLayer(layer.uid);
                      }}
                      title="Remove layer"
                    >
                      <X size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Selected layer sliders */}
          {selectedLayer && (
            <div
              style={{
                padding: '0.65rem',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                fontSize: '0.74rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <strong>Layer #{selectedIndex + 1}</strong>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                    onClick={() => updateSelected({ flipX: !selectedLayer.flipX })}
                  >
                    <FlipHorizontal2 size={12} /> Flip
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={layers.length >= MAX_TILE_ICON_LAYERS}
                    style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                    onClick={() => duplicateLayer(selectedLayer.uid)}
                  >
                    <Copy size={12} /> Dup
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                    onClick={() => removeLayer(selectedLayer.uid)}
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </div>
              </div>

              <label style={{ display: 'grid', gridTemplateColumns: '56px 1fr 40px', gap: '8px', alignItems: 'center' }}>
                <span>Scale</span>
                <input
                  type="range"
                  min={20}
                  max={160}
                  step={1}
                  value={Math.round(selectedLayer.scale * 100)}
                  onChange={(e) => updateSelected({ scale: Number(e.target.value) / 100 })}
                />
                <span style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                  {Math.round(selectedLayer.scale * 100)}%
                </span>
              </label>

              <label style={{ display: 'grid', gridTemplateColumns: '56px 1fr 40px', gap: '8px', alignItems: 'center' }}>
                <span>Rotate</span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={selectedLayer.rotation}
                  onChange={(e) => updateSelected({ rotation: Number(e.target.value) })}
                />
                <span style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                  {selectedLayer.rotation}°
                </span>
              </label>

              <label style={{ display: 'grid', gridTemplateColumns: '56px 1fr 40px', gap: '8px', alignItems: 'center' }}>
                <span>Opacity</span>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={Math.round((selectedLayer.opacity ?? 1) * 100)}
                  onChange={(e) => updateSelected({ opacity: Number(e.target.value) / 100 })}
                />
                <span style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                  {Math.round((selectedLayer.opacity ?? 1) * 100)}%
                </span>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          marginTop: '1rem',
          paddingTop: '0.75rem',
          borderTop: '1px solid var(--border-subtle)',
          flexWrap: 'wrap',
        }}
      >
        <button
          type="button"
          className="btn btn-secondary"
          disabled={layers.length === 0}
          onClick={() => {
            setLayers([]);
            setSelectedUid(null);
          }}
        >
          Clear All
        </button>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave}>
            Save Icon
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
