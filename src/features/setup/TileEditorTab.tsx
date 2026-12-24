import React, { useState, useEffect } from 'react';
import {
  Plus,
  Undo2,
  Redo2,
  Grid,
  Compass,
  X,
  Copy,
  Trash2,
} from 'lucide-react';
import {
  type BoardCommandResult,
  type BoardEditorCommand,
} from '../../domain/boardEditor';
import {
  CANONICAL_TILE_STATUSES,
  OVERRIDE_PROPERTY_KEYS,
  TILE_STATUS_META,
  normalizeTileStatus,
} from '../../domain/tileStyle';
import type { EventConfig, TileDefinition, TileShape } from '../../types';

interface TileEditorTabProps {
  config: EventConfig;
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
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
  selectedTileId,
  canUndo,
  canRedo,
  isReadOnly,
  onDispatch,
}) => {
  const activeTile = selectedTileId ? tiles[selectedTileId] || null : null;

  const [renameIdInput, setRenameIdInput] = useState(selectedTileId || '');
  const [hasPendingOrGroup, setHasPendingOrGroup] = useState(false);
  const [newOverrideStatus, setNewOverrideStatus] = useState<string>('verified');
  const [newOverrideProp, setNewOverrideProp] = useState<string>('color');
  const [newOverrideVal, setNewOverrideVal] = useState<string>('#ffd700');

  useEffect(() => {
    setRenameIdInput(selectedTileId || '');
    setHasPendingOrGroup(false);
  }, [selectedTileId]);

  const currentPrereqGroups: string[][] = Array.isArray(activeTile?.prerequisites)
    ? activeTile.prerequisites.map((g) => (Array.isArray(g) ? g : [String(g)]))
    : [];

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

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
              Description & Rules
            </label>
            <textarea
              className="input"
              rows={2}
              disabled={isReadOnly}
              value={activeTile.description}
              onChange={(e) =>
                onDispatch({
                  type: 'update_tile',
                  tileId: activeTile.id,
                  updates: { description: e.target.value },
                })
              }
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

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                  X ({((activeTile.bounds.x / (config.virtualWidth || 3000)) * 100).toFixed(1)}%)
                </span>
                <input
                  type="number"
                  className="input"
                  disabled={isReadOnly}
                  value={activeTile.bounds.x}
                  onChange={(e) =>
                    onDispatch({
                      type: 'update_tile',
                      tileId: activeTile.id,
                      updates: { bounds: { ...activeTile.bounds, x: Number(e.target.value) } },
                    })
                  }
                />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                  Y ({((activeTile.bounds.y / (config.virtualHeight || 2000)) * 100).toFixed(1)}%)
                </span>
                <input
                  type="number"
                  className="input"
                  disabled={isReadOnly}
                  value={activeTile.bounds.y}
                  onChange={(e) =>
                    onDispatch({
                      type: 'update_tile',
                      tileId: activeTile.id,
                      updates: { bounds: { ...activeTile.bounds, y: Number(e.target.value) } },
                    })
                  }
                />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Width</span>
                <input
                  type="number"
                  className="input"
                  disabled={isReadOnly}
                  value={activeTile.bounds.width}
                  onChange={(e) =>
                    onDispatch({
                      type: 'update_tile',
                      tileId: activeTile.id,
                      updates: {
                        bounds: { ...activeTile.bounds, width: Number(e.target.value) },
                      },
                    })
                  }
                />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Height</span>
                <input
                  type="number"
                  className="input"
                  disabled={isReadOnly}
                  value={activeTile.bounds.height}
                  onChange={(e) =>
                    onDispatch({
                      type: 'update_tile',
                      tileId: activeTile.id,
                      updates: {
                        bounds: { ...activeTile.bounds, height: Number(e.target.value) },
                      },
                    })
                  }
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" disabled={isReadOnly} style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => onDispatch({ type: 'nudge_tile', tileId: activeTile.id, axis: 'x', delta: -10 })}>← 10</button>
              <button type="button" className="btn btn-secondary" disabled={isReadOnly} style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => onDispatch({ type: 'nudge_tile', tileId: activeTile.id, axis: 'x', delta: 10 })}>10 →</button>
              <button type="button" className="btn btn-secondary" disabled={isReadOnly} style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => onDispatch({ type: 'nudge_tile', tileId: activeTile.id, axis: 'y', delta: -10 })}>↑ 10</button>
              <button type="button" className="btn btn-secondary" disabled={isReadOnly} style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => onDispatch({ type: 'nudge_tile', tileId: activeTile.id, axis: 'y', delta: 10 })}>↓ 10</button>
            </div>
          </div>

          {/* Prerequisites Editor (pending empty OR group stays UI-only) */}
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
                disabled={isReadOnly || hasPendingOrGroup}
                onClick={() => setHasPendingOrGroup(true)}
              >
                + OR Group
              </button>
            </div>

            {currentPrereqGroups.length === 0 && !hasPendingOrGroup ? (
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
                        disabled={isReadOnly}
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            onDispatch({
                              type: 'add_prereq',
                              tileId: activeTile.id,
                              groupIndex: gIdx,
                              prereqId: e.target.value,
                            });
                          }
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
                            disabled={isReadOnly}
                            onClick={() =>
                              onDispatch({
                                type: 'remove_prereq',
                                tileId: activeTile.id,
                                groupIndex: gIdx,
                                prereqId: reqId,
                              })
                            }
                            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}

                {hasPendingOrGroup && (
                  <div
                    style={{
                      padding: '6px 8px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(0,0,0,0.16)',
                      border: '1px dashed var(--accent-primary)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
                        {currentPrereqGroups.length === 0 ? 'ALL of:' : 'OR ALL of:'}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <select
                          className="input"
                          style={{ width: 'auto', padding: '2px 6px', fontSize: '0.7rem' }}
                          disabled={isReadOnly}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              const res = onDispatch({
                                type: 'add_prereq',
                                tileId: activeTile.id,
                                groupIndex: currentPrereqGroups.length,
                                prereqId: e.target.value,
                              });
                              if (res.ok) setHasPendingOrGroup(false);
                            }
                          }}
                        >
                          <option value="">+ Choose Tile</option>
                          {tileOrder
                            .filter((id) => id !== activeTile.id)
                            .map((id) => (
                              <option key={id} value={id}>
                                #{id} - {tiles[id]?.name || 'Unnamed'}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          style={{ padding: '2px' }}
                          title="Cancel empty OR group"
                          onClick={() => setHasPendingOrGroup(false)}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                      Pick a tile to create this group (empty groups are not saved).
                    </div>
                  </div>
                )}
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
                placeholder="Value (e.g. #ffd700, 0.7, true, https://...)"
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
