import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Undo2,
  Redo2,
  Grid,
  Compass,
  Copy,
  Trash2,
  Sliders,
  Upload,
} from 'lucide-react';
import { HelpTip } from '../../components/ui/HelpTip';
import { BufferedNumberInput } from '../../components/ui/BufferedNumberInput';
import { MarkdownEditorField } from '../../components/ui/MarkdownEditorField';
import { SvgTile } from '../../components/board/SvgTile';
import { TileIdentityEmblem } from '../../components/board/TileIdentityEmblem';
import { resolveTileIdentityStamp } from '../../utils/tileIconStamp';
import { useUIStore } from '../../stores/uiStore';
import { TileIconComposerModal } from './TileIconComposerModal';
import {
  TileOverrideStudioModal,
  type TileOverrideDrawer,
} from './TileOverrideStudioModal';
import {
  MIN_TILE_SIZE,
  type BoardCanvasMeta,
  type BoardCommandResult,
  type BoardEditorCommand,
} from '../../domain/boardEditor';
import {
  getEffectiveTileConditions,
  resolveEventBoards,
  resolveUseTilePoints,
} from '../../domain/conditions';
import {
  TILE_STATUS_META,
  countTileOverrides,
  getOverriddenStatuses,
  serializeTileOverrides,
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
  activeBoardMeta?: BoardCanvasMeta;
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
  activeBoardMeta,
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

  const addToast = useUIStore((s) => s.addToast);
  const [renameIdInput, setRenameIdInput] = useState(selectedTileId || '');
  const [isIconComposerOpen, setIsIconComposerOpen] = useState(false);
  const [isOverrideStudioOpen, setIsOverrideStudioOpen] = useState(false);
  const [overrideInitialDrawer, setOverrideInitialDrawer] = useState<TileOverrideDrawer>(null);

  useEffect(() => {
    setRenameIdInput(selectedTileId || '');
  }, [config.id, activeTile?.boardId, selectedTileId]);

  const handleConditionsChange = (next: ConditionExpression) => {
    if (!activeTile || isReadOnly) return;
    onDispatch({
      type: 'set_tile_conditions',
      tileId: activeTile.id,
      unlockConditions: next,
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

  const handleCopyOverridesJson = async () => {
    if (!activeTile) return;
    try {
      await navigator.clipboard.writeText(serializeTileOverrides(activeTile.overrides));
      addToast({
        type: 'success',
        title: 'Overrides Copied',
        message: `Copied ${countTileOverrides(activeTile.overrides)} override(s) from ${activeTile.id}.`,
      });
    } catch {
      addToast({
        type: 'warning',
        title: 'Copy Unavailable',
        message: 'Open Override Studio and expand "Inspect JSON" to copy manually.',
      });
    }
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

          <MarkdownEditorField
            label="Description & Rules"
            value={activeTile.description || ''}
            disabled={isReadOnly}
            allowImages
            resolverKey={`${config.id}:${activeTile.boardId ?? 'board_1'}:${selectedTileId}`}
            emptyPreviewText="No description entered yet."
            onChange={(next) =>
              onDispatch({
                type: 'update_tile',
                tileId: activeTile.id,
                updates: { description: next },
              })
            }
          />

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
              const vw = activeBoardMeta?.virtualWidth || config.virtualWidth || 3000;
              const vh = activeBoardMeta?.virtualHeight || config.virtualHeight || 2000;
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

          {/* Level 3 Per-Tile Visual Overrides Entry Card */}
          {(() => {
            const ovCount = countTileOverrides(activeTile.overrides);
            const ovStatuses = getOverriddenStatuses(activeTile.overrides);
            const previewSt = ovStatuses[0] ?? 'unlocked';
            const miniBounds = { x: 0, y: 0, width: 120, height: 100 };
            return (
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                    Level 3: Visual Overrides
                  </span>
                  <span className={`badge ${ovCount > 0 ? 'badge-partially-complete' : 'badge-locked'}`}>
                    {ovCount} override{ovCount === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="tov-compare-grid">
                  <div className="tov-compare-box">
                    <div className="tov-compare-stage" style={{ minHeight: '78px', padding: '6px' }}>
                      <svg width="78" height="65" viewBox="0 0 120 100" style={{ overflow: 'visible' }}>
                        <SvgTile
                          tile={{ ...activeTile, bounds: miniBounds, rotation: 0, overrides: null }}
                          status={previewSt}
                          eventConfig={config}
                          labelDisplayMode="none"
                          showPointsBadgeOverride={false}
                        />
                      </svg>
                    </div>
                    <div className="tov-compare-foot" style={{ justifyContent: 'center', fontSize: '0.66rem' }}>
                      Base ({TILE_STATUS_META[previewSt].shortLabel})
                    </div>
                  </div>
                  <div className="tov-compare-box tov-compare-box--accent">
                    <div className="tov-compare-stage" style={{ minHeight: '78px', padding: '6px' }}>
                      <svg width="78" height="65" viewBox="0 0 120 100" style={{ overflow: 'visible' }}>
                        <SvgTile
                          tile={{ ...activeTile, bounds: miniBounds, rotation: 0 }}
                          status={previewSt}
                          eventConfig={config}
                          labelDisplayMode="none"
                          showPointsBadgeOverride={false}
                        />
                      </svg>
                    </div>
                    <div className="tov-compare-foot" style={{ justifyContent: 'center', fontSize: '0.66rem' }}>
                      With Override
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                  {ovStatuses.length > 0
                    ? `Customized: ${ovStatuses.map((s) => TILE_STATUS_META[s].shortLabel).join(', ')}.`
                    : 'Inheriting all Level 1 global styles.'}
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: '1 1 150px', fontSize: '0.76rem', padding: '6px 10px' }}
                    onClick={() => {
                      setOverrideInitialDrawer(null);
                      setIsOverrideStudioOpen(true);
                    }}
                  >
                    <Sliders size={13} />
                    <span>Open Override Studio</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.74rem', padding: '6px 9px' }}
                    disabled={ovCount === 0}
                    onClick={() => void handleCopyOverridesJson()}
                  >
                    <Copy size={12} />
                    <span>Copy JSON</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.74rem', padding: '6px 9px' }}
                    disabled={isReadOnly}
                    onClick={() => {
                      setOverrideInitialDrawer('import');
                      setIsOverrideStudioOpen(true);
                    }}
                  >
                    <Upload size={12} />
                    <span>Paste</span>
                  </button>
                </div>

                <TileOverrideStudioModal
                  isOpen={isOverrideStudioOpen}
                  initialDrawer={overrideInitialDrawer}
                  tile={activeTile}
                  config={config}
                  allTiles={effectiveAllTiles}
                  allTileOrder={effectiveAllOrder}
                  isReadOnly={isReadOnly}
                  onClose={() => {
                    setIsOverrideStudioOpen(false);
                    setOverrideInitialDrawer(null);
                  }}
                  onSaveOverrides={(overrides) =>
                    onDispatch({
                      type: 'replace_tile_overrides',
                      tileId: activeTile.id,
                      overrides,
                    })
                  }
                  onApplyBulk={(tileIds, overrides, mode) =>
                    onDispatch({
                      type: 'apply_tile_overrides_bulk',
                      tileIds,
                      overrides,
                      mode,
                    })
                  }
                />
              </div>
            );
          })()}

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
