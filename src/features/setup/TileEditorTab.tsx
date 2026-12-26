import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus,
  Undo2,
  Redo2,
  Grid,
  Compass,
  X,
  Copy,
  Trash2,
  Eye,
  Pencil,
  Link2,
  ImagePlus,
  Loader2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';
import { HelpTip } from '../../components/ui/HelpTip';
import { BufferedNumberInput } from '../../components/ui/BufferedNumberInput';
import { AutoGrowTextarea } from '../../components/ui/AutoGrowTextarea';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { TileDescriptionMarkdown } from '../../components/board/TileDescriptionMarkdown';
import { TileIdentityEmblem } from '../../components/board/TileIdentityEmblem';
import { resolveTileIdentityStamp } from '../../utils/tileIconStamp';
import { TileIconComposerModal } from './TileIconComposerModal';
import { sanitizeMarkdownUrl } from '../../utils/tileMarkdown';
import { inspectPostimgUrl, resolveBoardImageUrl } from '../../services/imageResolver';
import {
  MIN_TILE_SIZE,
  type BoardCommandResult,
  type BoardEditorCommand,
} from '../../domain/boardEditor';
import {
  getEffectiveTileConditions,
  resolveEventBoards,
  resolveUseTilePoints,
} from '../../domain/conditions';
import {
  CANONICAL_TILE_STATUSES,
  OVERRIDE_PROPERTY_KEYS,
  TILE_STATUS_META,
  normalizeTileStatus,
} from '../../domain/tileStyle';
import type {
  ConditionExpression,
  EventConfig,
  ScoringMode,
  TileDefinition,
  TileShape,
} from '../../types';
import { ConditionBuilder } from './ConditionBuilder';

interface TileEditorTabProps {
  config: EventConfig;
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
  allTiles?: Record<string, TileDefinition>;
  allTileOrder?: string[];
  selectedTileId: string;
  canUndo: boolean;
  canRedo: boolean;
  isReadOnly: boolean;
  onDispatch: (command: BoardEditorCommand, options?: { skipAutoSave?: boolean }) => BoardCommandResult;
}

export const TileEditorTab: React.FC<TileEditorTabProps> = ({
  config,
  tiles,
  tileOrder,
  allTiles,
  allTileOrder,
  selectedTileId,
  canUndo,
  canRedo,
  isReadOnly,
  onDispatch,
}) => {
  const effectiveAllTiles = allTiles || tiles;
  const effectiveAllOrder = allTileOrder || tileOrder;
  const activeTile = selectedTileId ? effectiveAllTiles[selectedTileId] || tiles[selectedTileId] || null : null;
  const scoringMode: ScoringMode = config.scoringMode ?? 'total_points';
  const hidePoints = !resolveUseTilePoints(config);
  const boards = useMemo(
    () => resolveEventBoards(config.boards, config.boardTitle || 'Main Board'),
    [config.boards, config.boardTitle]
  );

  const [renameIdInput, setRenameIdInput] = useState(selectedTileId || '');
  const [newOverrideStatus, setNewOverrideStatus] = useState<string>('verified');
  const [newOverrideProp, setNewOverrideProp] = useState<string>('color');
  const [newOverrideVal, setNewOverrideVal] = useState<string>('#ffd700');

  // Markdown Description Editor state
  const [descMode, setDescMode] = useState<'edit' | 'preview'>('edit');
  const [descInsertPanel, setDescInsertPanel] = useState<'none' | 'link' | 'image'>('none');
  const [linkTextInput, setLinkTextInput] = useState('');
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [imageAltInput, setImageAltInput] = useState('');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [insertError, setInsertError] = useState<string | null>(null);
  const [isResolvingInsertImage, setIsResolvingInsertImage] = useState(false);
  const [previewLightbox, setPreviewLightbox] = useState<{ url: string; alt: string } | null>(null);
  const [previewLightboxZoom, setPreviewLightboxZoom] = useState(1);
  const [isIconComposerOpen, setIsIconComposerOpen] = useState(false);
  const descSelectionRef = useRef<{ start: number; end: number } | null>(null);

  useEffect(() => {
    setRenameIdInput(selectedTileId || '');
    setDescInsertPanel('none');
    setInsertError(null);
    descSelectionRef.current = null;
  }, [selectedTileId]);

  const insertIntoDescription = (snippet: string, prependNewline = false) => {
    if (!activeTile || isReadOnly) return;
    const current = activeTile.description || '';
    const sel = descSelectionRef.current;
    let next: string;
    if (sel && sel.start >= 0 && sel.end <= current.length) {
      const before = current.slice(0, sel.start);
      const after = current.slice(sel.end);
      const prefix = prependNewline && before.length > 0 && !before.endsWith('\n') ? '\n' : '';
      const suffix = prependNewline && after.length > 0 && !after.startsWith('\n') ? '\n' : '';
      next = `${before}${prefix}${snippet}${suffix}${after}`;
    } else {
      const sep =
        current.length === 0 ? '' : prependNewline ? (current.endsWith('\n') ? '' : '\n') : ' ';
      next = `${current}${sep}${snippet}`;
    }
    onDispatch({
      type: 'update_tile',
      tileId: activeTile.id,
      updates: { description: next },
    });
    descSelectionRef.current = null;
  };

  const handleInsertLink = () => {
    setInsertError(null);
    const sanitized = sanitizeMarkdownUrl(linkUrlInput);
    if (!sanitized) {
      setInsertError('Enter a valid http:// or https:// URL.');
      return;
    }
    const label = linkTextInput.trim() || sanitized;
    insertIntoDescription(`[${label}](${sanitized})`);
    setLinkTextInput('');
    setLinkUrlInput('');
    setDescInsertPanel('none');
    setDescMode('edit');
  };

  const handleInsertImage = async () => {
    setInsertError(null);
    const rawUrl = imageUrlInput.trim();
    const initialSanitized = sanitizeMarkdownUrl(rawUrl);
    if (!initialSanitized) {
      setInsertError('Enter a valid http:// or https:// image URL.');
      return;
    }

    let finalUrl = initialSanitized;
    const postimgInfo = inspectPostimgUrl(initialSanitized);
    if (postimgInfo.isPostimg) {
      setIsResolvingInsertImage(true);
      try {
        const res = await resolveBoardImageUrl(initialSanitized);
        if (res.resolvedUrl) {
          finalUrl = sanitizeMarkdownUrl(res.resolvedUrl) ?? initialSanitized;
        } else if (res.error) {
          setInsertError(res.error);
          return;
        }
      } finally {
        setIsResolvingInsertImage(false);
      }
    }

    const alt = imageAltInput.trim() || 'Reference image';
    insertIntoDescription(`![${alt}](${finalUrl})`, true);
    setImageAltInput('');
    setImageUrlInput('');
    setDescInsertPanel('none');
    setDescMode('edit');
  };

  const handleConditionsChange = (next: ConditionExpression) => {
    if (!activeTile || isReadOnly) return;
    const onlyTileClauses = next.every((g) =>
      (g.allOf || []).every((c) => c.type === 'tile')
    );
    const legacyPrereqs = onlyTileClauses
      ? next.map((g) =>
          (g.allOf || []).map((c) => (c.type === 'tile' ? c.tileId : '')).filter(Boolean)
        )
      : [];
    onDispatch({
      type: 'update_tile',
      tileId: activeTile.id,
      updates: {
        unlockConditions: next,
        prerequisites: legacyPrereqs,
      },
    });
  };

  const handleRenameApply = () => {
    if (!activeTile || isReadOnly) return;
    const res = onDispatch({
      type: 'rename_tile_id',
      oldId: activeTile.id,
      newId: renameIdInput,
    });
    if (!res.ok) {
      setRenameIdInput(activeTile.id);
    }
  };

  const handleDelete = () => {
    if (!activeTile || isReadOnly) return;
    if (!confirm(`Delete tile "${activeTile.name || activeTile.id}"?`)) return;
    onDispatch({ type: 'delete_tile', tileId: activeTile.id });
  };

  const handleAddOverride = () => {
    if (!activeTile || isReadOnly) return;
    onDispatch({
      type: 'set_tile_override',
      tileId: activeTile.id,
      status: newOverrideStatus,
      prop: newOverrideProp,
      rawValue: newOverrideVal,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={isReadOnly}
            onClick={() => onDispatch({ type: 'add_tile' })}
          >
            <Plus size={15} />
            <span>Add Tile</span>
          </button>

          <div style={{ display: 'flex', gap: '4px' }}>
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              disabled={!canUndo || isReadOnly}
              onClick={() => onDispatch({ type: 'undo' })}
              title="Undo (Ctrl+Z)"
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              disabled={!canRedo || isReadOnly}
              onClick={() => onDispatch({ type: 'redo' })}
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
            onChange={(e) =>
              onDispatch({ type: 'select_tile', tileId: e.target.value }, { skipAutoSave: true })
            }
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
          {/* Tile ID Rename + Points (hidden in tile_count mode) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: hidePoints ? '1fr' : '1fr 110px',
              gap: '8px',
              alignItems: 'end',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                Tile ID
              </label>
              <div style={{ display: 'flex', gap: '4px' }}>
                <input
                  type="text"
                  className="input"
                  disabled={isReadOnly}
                  value={renameIdInput}
                  onChange={(e) => setRenameIdInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isReadOnly || renameIdInput.trim() === activeTile.id}
                  onClick={handleRenameApply}
                  style={{ padding: '0.4rem 0.6rem', fontSize: '0.75rem' }}
                >
                  Apply
                </button>
              </div>
            </div>
            {!hidePoints && (
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                  Points
                </label>
                <input
                  type="number"
                  className="input"
                  disabled={isReadOnly}
                  value={activeTile.points}
                  onChange={(e) =>
                    onDispatch({
                      type: 'update_tile',
                      tileId: activeTile.id,
                      updates: { points: Number(e.target.value) },
                    })
                  }
                />
              </div>
            )}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
              Challenge Name
            </label>
            <input
              type="text"
              className="input"
              disabled={isReadOnly}
              value={activeTile.name}
              onChange={(e) =>
                onDispatch({
                  type: 'update_tile',
                  tileId: activeTile.id,
                  updates: { name: e.target.value },
                })
              }
            />
          </div>

          {/* Bonus Tile Options */}
          <div
            style={{
              padding: '8px 10px',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={Boolean(activeTile.isBonusTile)}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_tile',
                    tileId: activeTile.id,
                    updates: { isBonusTile: e.target.checked },
                  })
                }
              />
              <span>Bonus Tile</span>
              <HelpTip
                label="About Bonus Tile"
                text="Excluded from 'All Standard Tiles on Board' counts so you can award full-board completion bonuses without circular loops."
              />
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={Boolean(activeTile.autoCompleteOnUnlock)}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_tile',
                    tileId: activeTile.id,
                    updates: { autoCompleteOnUnlock: e.target.checked },
                  })
                }
              />
              <span>Auto-Complete When Unlocked</span>
              <HelpTip
                label="About Auto-Complete Bonus"
                text="Automatically marks this tile complete and awards points the moment its Unlock Conditions are met — no manual submission needed."
              />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                Category
              </label>
              <select
                className="input"
                disabled={isReadOnly}
                value={activeTile.category || 'general'}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_tile',
                    tileId: activeTile.id,
                    updates: { category: e.target.value },
                  })
                }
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
                disabled={isReadOnly}
                value={activeTile.tier || 'medium'}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_tile',
                    tileId: activeTile.id,
                    updates: { tier: e.target.value },
                  })
                }
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="elite">Elite</option>
                <option value="master">Master</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Description &amp; Rules
              </label>
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn ${descMode === 'edit' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                  onClick={() => setDescMode('edit')}
                >
                  <Pencil size={11} />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  className={`btn ${descMode === 'preview' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                  onClick={() => setDescMode('preview')}
                >
                  <Eye size={11} />
                  <span>Preview</span>
                </button>
                {!isReadOnly && (
                  <>
                    <button
                      type="button"
                      className={`btn ${descInsertPanel === 'link' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                      onClick={() => {
                        setInsertError(null);
                        setDescInsertPanel((p) => (p === 'link' ? 'none' : 'link'));
                      }}
                    >
                      <Link2 size={11} />
                      <span>Link</span>
                    </button>
                    <button
                      type="button"
                      className={`btn ${descInsertPanel === 'image' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                      onClick={() => {
                        setInsertError(null);
                        setDescInsertPanel((p) => (p === 'image' ? 'none' : 'image'));
                      }}
                    >
                      <ImagePlus size={11} />
                      <span>Image</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {!isReadOnly && descInsertPanel === 'link' && (
              <div
                style={{
                  padding: '8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <input
                  type="text"
                  className="input"
                  placeholder="Link text (e.g. OSRS Wiki guide)"
                  value={linkTextInput}
                  onChange={(e) => setLinkTextInput(e.target.value)}
                />
                <input
                  type="url"
                  className="input"
                  placeholder="https://..."
                  value={linkUrlInput}
                  onChange={(e) => setLinkUrlInput(e.target.value)}
                />
                {insertError && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--danger)' }}>{insertError}</div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                    onClick={() => {
                      setDescInsertPanel('none');
                      setInsertError(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                    onClick={handleInsertLink}
                  >
                    Insert Link
                  </button>
                </div>
              </div>
            )}

            {!isReadOnly && descInsertPanel === 'image' && (
              <div
                style={{
                  padding: '8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <input
                  type="text"
                  className="input"
                  placeholder="Alt label (e.g. Drop table reference)"
                  value={imageAltInput}
                  onChange={(e) => setImageAltInput(e.target.value)}
                />
                <input
                  type="url"
                  className="input"
                  placeholder="https://... (Postimg links auto-resolve)"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                />
                {insertError && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--danger)' }}>{insertError}</div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                    onClick={() => {
                      setDescInsertPanel('none');
                      setInsertError(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isResolvingInsertImage}
                    style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                    onClick={() => void handleInsertImage()}
                  >
                    {isResolvingInsertImage && <Loader2 size={12} className="spin-icon" />}
                    <span>{isResolvingInsertImage ? 'Resolving...' : 'Insert Image'}</span>
                  </button>
                </div>
              </div>
            )}

            {descMode === 'edit' ? (
              <AutoGrowTextarea
                rows={3}
                disabled={isReadOnly}
                placeholder="Supports Markdown formatting and line breaks..."
                value={activeTile.description}
                onSelect={(e) => {
                  const target = e.currentTarget;
                  descSelectionRef.current = {
                    start: target.selectionStart,
                    end: target.selectionEnd,
                  };
                }}
                onChange={(e) => {
                  descSelectionRef.current = {
                    start: e.target.selectionStart,
                    end: e.target.selectionEnd,
                  };
                  onDispatch({
                    type: 'update_tile',
                    tileId: activeTile.id,
                    updates: { description: e.target.value },
                  });
                }}
              />
            ) : (
              <div
                style={{
                  minHeight: '76px',
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface-elevated)',
                }}
              >
                {activeTile.description?.trim() ? (
                  <TileDescriptionMarkdown
                    content={activeTile.description}
                    variant="preview"
                    onImageClick={(url, alt) => {
                      setPreviewLightbox({ url, alt });
                      setPreviewLightboxZoom(1);
                    }}
                  />
                ) : (
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    No description entered yet.
                  </span>
                )}
              </div>
            )}

            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
              <code>**bold**</code> · <code>*italic*</code> · <code>[link](url)</code> ·{' '}
              <code>![img](url)</code> · Enter = line break
            </div>
          </div>

          <ModalDialog
            isOpen={Boolean(previewLightbox)}
            onClose={() => setPreviewLightbox(null)}
            maxWidth="900px"
            title={previewLightbox?.alt?.trim() || 'Image Preview'}
          >
            {previewLightbox && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-label="Zoom in"
                    onClick={() => setPreviewLightboxZoom((z) => Math.min(3, z + 0.25))}
                  >
                    <ZoomIn size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-label="Zoom out"
                    onClick={() => setPreviewLightboxZoom((z) => Math.max(0.5, z - 0.25))}
                  >
                    <ZoomOut size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-label="Reset zoom"
                    onClick={() => setPreviewLightboxZoom(1)}
                  >
                    <RotateCcw size={15} />
                  </button>
                  <span style={{ fontSize: '0.85rem', minWidth: '46px', textAlign: 'center' }}>
                    {Math.round(previewLightboxZoom * 100)}%
                  </span>
                  <a
                    href={previewLightbox.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary"
                  >
                    <ExternalLink size={14} />
                    <span>Open Original</span>
                  </a>
                </div>
                <div style={{ overflow: 'auto', maxHeight: '70vh', maxWidth: '100%' }}>
                  <img
                    src={previewLightbox.url}
                    alt={previewLightbox.alt || 'Image preview'}
                    style={{
                      transform: `scale(${previewLightboxZoom})`,
                      transformOrigin: 'top center',
                      maxWidth: '100%',
                      maxHeight: '65vh',
                      borderRadius: '8px',
                      display: 'block',
                    }}
                  />
                </div>
              </div>
            )}
          </ModalDialog>

          {/* Tile Identity Icon (Optional — Modal, Activity Feed & Tooltips) */}
          {(() => {
            const tileStamp = resolveTileIdentityStamp(activeTile);
            return (
              <div
                style={{
                  padding: '0.7rem 0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <TileIdentityEmblem stamp={tileStamp} size={44} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                      Tile Identity Icon (Optional)
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      {tileStamp
                        ? `${tileStamp.layers.length} layer(s) • Shown in Modal, Feed & Tooltips`
                        : 'Add Wiki items/bosses or a custom image/GIF'}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isReadOnly}
                    style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                    onClick={() => setIsIconComposerOpen(true)}
                  >
                    {tileStamp ? 'Edit Icon' : 'Add Icon'}
                  </button>
                  {tileStamp && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={isReadOnly}
                      style={{ padding: '4px 8px', fontSize: '0.74rem' }}
                      onClick={() =>
                        onDispatch({
                          type: 'update_tile',
                          tileId: activeTile.id,
                          updates: { iconStamp: null, iconUrl: null },
                        })
                      }
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          <TileIconComposerModal
            isOpen={isIconComposerOpen}
            tileLabel={`${activeTile.id}: ${activeTile.name || 'Unnamed'}`}
            initialStamp={resolveTileIdentityStamp(activeTile)}
            onSave={(nextStamp) =>
              onDispatch({
                type: 'update_tile',
                tileId: activeTile.id,
                updates: { iconStamp: nextStamp },
              })
            }
            onClose={() => setIsIconComposerOpen(false)}
          />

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
                  disabled={isReadOnly}
                  className={`btn ${activeTile.shape === sh.id ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ padding: '5px 4px', fontSize: '0.74rem' }}
                  onClick={() =>
                    onDispatch({
                      type: 'update_tile',
                      tileId: activeTile.id,
                      updates: { shape: sh.id },
                    })
                  }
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
                  disabled={isReadOnly}
                  onClick={() =>
                    onDispatch({ type: 'snap_tile_to_grid', tileId: activeTile.id, gridSize: 20 })
                  }
                  title="Snap to 20px Grid"
                >
                  <Grid size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-icon"
                  disabled={isReadOnly}
                  onClick={() => onDispatch({ type: 'center_tile', tileId: activeTile.id })}
                  title="Center Tile"
                >
                  <Compass size={13} />
                </button>
              </div>
            </div>

            {(() => {
              const vw = config.virtualWidth || 3000;
              const vh = config.virtualHeight || 2000;
              return (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      X ({((activeTile.bounds.x / vw) * 100).toFixed(1)}%)
                    </span>
                    <BufferedNumberInput
                      className="input"
                      aria-label="Tile X position"
                      min={0}
                      max={Math.max(0, vw - activeTile.bounds.width)}
                      disabled={isReadOnly}
                      value={activeTile.bounds.x}
                      onCommit={(nextX) =>
                        onDispatch({
                          type: 'update_tile',
                          tileId: activeTile.id,
                          updates: { bounds: { ...activeTile.bounds, x: nextX } },
                        })
                      }
                    />
                  </div>
                  <div>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      Y ({((activeTile.bounds.y / vh) * 100).toFixed(1)}%)
                    </span>
                    <BufferedNumberInput
                      className="input"
                      aria-label="Tile Y position"
                      min={0}
                      max={Math.max(0, vh - activeTile.bounds.height)}
                      disabled={isReadOnly}
                      value={activeTile.bounds.y}
                      onCommit={(nextY) =>
                        onDispatch({
                          type: 'update_tile',
                          tileId: activeTile.id,
                          updates: { bounds: { ...activeTile.bounds, y: nextY } },
                        })
                      }
                    />
                  </div>
                  <div>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Width</span>
                    <BufferedNumberInput
                      className="input"
                      aria-label="Tile width"
                      min={MIN_TILE_SIZE}
                      max={vw}
                      disabled={isReadOnly}
                      value={activeTile.bounds.width}
                      onCommit={(nextWidth) =>
                        onDispatch({
                          type: 'update_tile',
                          tileId: activeTile.id,
                          updates: {
                            bounds: { ...activeTile.bounds, width: nextWidth },
                          },
                        })
                      }
                    />
                  </div>
                  <div>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Height</span>
                    <BufferedNumberInput
                      className="input"
                      aria-label="Tile height"
                      min={MIN_TILE_SIZE}
                      max={vh}
                      disabled={isReadOnly}
                      value={activeTile.bounds.height}
                      onCommit={(nextHeight) =>
                        onDispatch({
                          type: 'update_tile',
                          tileId: activeTile.id,
                          updates: {
                            bounds: { ...activeTile.bounds, height: nextHeight },
                          },
                        })
                      }
                    />
                  </div>
                </div>
              );
            })()}

            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" disabled={isReadOnly} style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => onDispatch({ type: 'nudge_tile', tileId: activeTile.id, axis: 'x', delta: -10 })}>← 10</button>
              <button type="button" className="btn btn-secondary" disabled={isReadOnly} style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => onDispatch({ type: 'nudge_tile', tileId: activeTile.id, axis: 'x', delta: 10 })}>10 →</button>
              <button type="button" className="btn btn-secondary" disabled={isReadOnly} style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => onDispatch({ type: 'nudge_tile', tileId: activeTile.id, axis: 'y', delta: -10 })}>↑ 10</button>
              <button type="button" className="btn btn-secondary" disabled={isReadOnly} style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => onDispatch({ type: 'nudge_tile', tileId: activeTile.id, axis: 'y', delta: 10 })}>↓ 10</button>
            </div>
          </div>

          {/* Unified Unlock Conditions Editor */}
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
            <div style={{ fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center' }}>
              <span>Unlock Conditions (OR / AND)</span>
              <HelpTip
                label="About Unlock Conditions"
                text="Combine completed tiles, board point sums, tile counts, or 'All Standard Tiles on Board'. Leave empty to unlock from the start."
              />
            </div>

            <ConditionBuilder
              value={getEffectiveTileConditions(activeTile)}
              boards={boards}
              tiles={effectiveAllTiles}
              tileOrder={effectiveAllOrder}
              scoringMode={scoringMode}
              excludeTileId={activeTile.id}
              isReadOnly={isReadOnly}
              emptyLabel="No prerequisites (unlocked from start)."
              onChange={handleConditionsChange}
            />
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
                {CANONICAL_TILE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {TILE_STATUS_META[st].label}
                  </option>
                ))}
              </select>
              <select
                className="input"
                style={{ fontSize: '0.76rem' }}
                value={newOverrideProp}
                onChange={(e) => setNewOverrideProp(e.target.value)}
              >
                {OVERRIDE_PROPERTY_KEYS.map((k) => (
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
                placeholder={
                  newOverrideProp === 'stampImageUrl'
                    ? 'https://i.postimg.cc/...'
                    : newOverrideProp === 'stampPosition'
                      ? 'center, top-left, bottom-center...'
                      : newOverrideProp === 'stampScale'
                        ? 'e.g. 0.6 (1 = full tile)'
                        : newOverrideProp === 'useStampByDefault'
                          ? 'true or false'
                          : 'Value (e.g. #ffd700, 0.7, true, https://...)'
                }
                value={newOverrideVal}
                onChange={(e) => setNewOverrideVal(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isReadOnly}
                onClick={handleAddOverride}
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
                        <strong>
                          {(() => {
                            const canonical = normalizeTileStatus(stKey);
                            return canonical ? TILE_STATUS_META[canonical].shortLabel : stKey;
                          })()}
                        </strong>
                        .{pKey} = <code>{String(pVal)}</code>
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        disabled={isReadOnly}
                        style={{ padding: '2px', color: 'var(--danger)' }}
                        onClick={() =>
                          onDispatch({
                            type: 'remove_tile_override',
                            tileId: activeTile.id,
                            status: stKey,
                            prop: pKey,
                          })
                        }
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
              disabled={isReadOnly}
              onClick={() => onDispatch({ type: 'duplicate_tile', tileId: activeTile.id })}
            >
              <Copy size={14} />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={isReadOnly}
              onClick={handleDelete}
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
  );
};
