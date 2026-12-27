import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Layers,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import { HelpTip } from '../../components/ui/HelpTip';
import { BufferedNumberInput } from '../../components/ui/BufferedNumberInput';
import type { BoardImageStatus } from '../../components/board/VirtualCanvas';
import {
  MAX_VIRTUAL_DIM,
  MIN_VIRTUAL_DIM,
  type BoardCanvasMeta,
  type BoardCommandResult,
  type BoardEditorCommand,
} from '../../domain/boardEditor';
import type { BoardIndexEntry, ScoringMode, TileDefinition } from '../../types';
import { ConditionBuilder } from './ConditionBuilder';
import { BoardImageStatusBar } from './BoardImageStatusBar';
import { BackdropColorField } from './BackdropColorField';
import { usePostimgResolver } from './usePostimgResolver';

export interface MultiBoardStripProps {
  eventId: string;
  boards: BoardIndexEntry[];
  activeBoardId: string;
  activeBoardMeta: BoardCanvasMeta;
  tileCountsByBoard: Record<string, number>;
  allTiles: Record<string, TileDefinition>;
  allTileOrder: string[];
  scoringMode: ScoringMode;
  eventDefaultBackdropColor?: string | null;
  imageStatus: BoardImageStatus;
  onResolvingChange?: (resolving: boolean) => void;
  isReadOnly: boolean;
  onDispatch: (
    command: BoardEditorCommand,
    options?: { skipAutoSave?: boolean }
  ) => BoardCommandResult;
}

export const MultiBoardStrip: React.FC<MultiBoardStripProps> = ({
  eventId,
  boards,
  activeBoardId,
  activeBoardMeta,
  tileCountsByBoard,
  allTiles,
  allTileOrder,
  scoringMode,
  eventDefaultBackdropColor = null,
  imageStatus,
  onResolvingChange,
  isReadOnly,
  onDispatch,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const boardArtResolver = usePostimgResolver(`${eventId}:multiboard:${activeBoardId}`);

  useEffect(() => {
    onResolvingChange?.(boardArtResolver.isResolving);
  }, [boardArtResolver.isResolving, onResolvingChange]);
  const activeBoard = boards.find((b) => b.id === activeBoardId) || boards[0];
  if (!activeBoard) return null;

  const applyResolvedBoardArt = (
    targetBoardId: string,
    resolved: { url: string; lowResUrl: string | null }
  ) => {
    const currentUrl = activeBoardMeta.boardImageUrl || '';
    const currentLowRes = activeBoardMeta.boardImageLowResUrl ?? null;
    if (
      targetBoardId === activeBoard.id &&
      resolved.url === currentUrl &&
      resolved.lowResUrl === currentLowRes
    ) {
      return;
    }
    onDispatch({
      type: 'update_board',
      boardId: targetBoardId,
      canvasUpdates: {
        boardImageUrl: resolved.url,
        boardImageLowResUrl: resolved.lowResUrl,
      },
    });
  };

  const resolveAuxImageOnBlur = (
    rawUrl: string,
    field: 'coverImageUrl' | 'censoredBoardImageUrl'
  ) => {
    const targetBoardId = activeBoard.id;
    boardArtResolver.resolveField(field, rawUrl, ({ url }) => {
      onDispatch({
        type: 'update_board',
        boardId: targetBoardId,
        updates: { [field]: url },
      });
    });
  };

  const activeIdx = boards.findIndex((b) => b.id === activeBoard.id);

  const handleDeleteBoard = () => {
    if (boards.length <= 1 || isReadOnly) return;
    if (
      !confirm(
        `Delete board "${activeBoard.title}" and all ${tileCountsByBoard[activeBoard.id] || 0} tiles on it? References to it in unlock rules will be removed.`
      )
    ) {
      return;
    }
    onDispatch({ type: 'delete_board', boardId: activeBoard.id });
  };

  return (
    <div
      className="card"
      style={{
        marginBottom: '1rem',
        padding: '0.75rem 1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
      }}
    >
      {/* Top Board Switcher Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              marginRight: '4px',
            }}
          >
            <Layers size={14} />
            <span>Boards:</span>
          </span>

          {boards.map((b) => {
            const isActive = b.id === activeBoard.id;
            return (
              <button
                key={b.id}
                type="button"
                className={`btn ${isActive ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '0.32rem 0.7rem', fontSize: '0.78rem' }}
                onClick={() =>
                  onDispatch({ type: 'select_board', boardId: b.id }, { skipAutoSave: true })
                }
              >
                <span>
                  {b.order + 1}. {b.title} ({tileCountsByBoard[b.id] || 0})
                </span>
              </button>
            );
          })}

          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '0.32rem 0.65rem', fontSize: '0.78rem' }}
            disabled={isReadOnly}
            onClick={() => {
              onDispatch({ type: 'add_board' });
              setSettingsOpen(true);
            }}
          >
            <Plus size={14} />
            <span>Add Board</span>
          </button>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: '0.32rem 0.7rem', fontSize: '0.78rem' }}
          onClick={() => setSettingsOpen((v) => !v)}
        >
          <Settings2 size={14} />
          <span>Board Settings</span>
          {settingsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {/* Collapsible Active Board Settings Drawer */}
      {settingsOpen && (
        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: '0.75rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1rem',
          }}
        >
          {/* Left Column: Identity, Order, Spoiler Artwork */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label
                  htmlFor="mb-board-title"
                  style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}
                >
                  Board Title
                </label>
                <input
                  id="mb-board-title"
                  type="text"
                  className="input"
                  disabled={isReadOnly}
                  value={activeBoard.title}
                  onChange={(e) =>
                    onDispatch({
                      type: 'update_board',
                      boardId: activeBoard.id,
                      updates: { title: e.target.value },
                    })
                  }
                />
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-icon"
                disabled={isReadOnly || activeIdx <= 0}
                title="Move board earlier"
                onClick={() =>
                  onDispatch({
                    type: 'reorder_board',
                    boardId: activeBoard.id,
                    direction: 'up',
                  })
                }
              >
                <ArrowLeft size={14} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                disabled={isReadOnly || activeIdx >= boards.length - 1}
                title="Move board later"
                onClick={() =>
                  onDispatch({
                    type: 'reorder_board',
                    boardId: activeBoard.id,
                    direction: 'down',
                  })
                }
              >
                <ArrowRight size={14} />
              </button>
              <button
                type="button"
                className="btn btn-danger btn-icon"
                disabled={isReadOnly || boards.length <= 1}
                title="Delete board"
                onClick={handleDeleteBoard}
              >
                <Trash2 size={14} />
              </button>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={Boolean(activeBoard.hideTitleUntilUnlocked)}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_board',
                    boardId: activeBoard.id,
                    updates: { hideTitleUntilUnlocked: e.target.checked },
                  })
                }
              />
              <span>Hide board title until unlocked</span>
              <HelpTip
                label="About hiding board title"
                text="Shows 'Board N (Locked)' instead of the board title to teams that have not unlocked it yet."
              />
            </label>

            <div>
              <label
                htmlFor="mb-board-art"
                style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}
              >
                Real Board Artwork URL
                <HelpTip
                  label="About real board artwork"
                  text="Stored inside this board's rules-gated document so teams cannot inspect or read it before unlocking."
                />
              </label>
              <input
                id="mb-board-art"
                type="text"
                className="input"
                disabled={isReadOnly}
                placeholder="https://i.postimg.cc/..."
                value={activeBoardMeta.boardImageUrl || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  const targetBoardId = activeBoard.id;
                  onDispatch({
                    type: 'update_board',
                    boardId: targetBoardId,
                    canvasUpdates: { boardImageUrl: val || null },
                  });
                  boardArtResolver.scheduleResolve(val, (resolved) =>
                    applyResolvedBoardArt(targetBoardId, resolved)
                  );
                }}
                onBlur={(e) => {
                  const targetBoardId = activeBoard.id;
                  boardArtResolver.triggerResolve(e.target.value, (resolved) =>
                    applyResolvedBoardArt(targetBoardId, resolved)
                  );
                }}
              />
              <BoardImageStatusBar
                url={activeBoardMeta.boardImageUrl}
                imageStatus={imageStatus}
                isResolving={boardArtResolver.isResolving}
                notice={boardArtResolver.notice}
                resolveError={boardArtResolver.resolveError}
                isReadOnly={isReadOnly}
                compact
                onMatchAspectRatio={(dims) =>
                  onDispatch({
                    type: 'match_image_aspect',
                    imageWidth: dims.width,
                    imageHeight: dims.height,
                  })
                }
                onRetryResolve={() => {
                  const targetBoardId = activeBoard.id;
                  boardArtResolver.triggerResolve(
                    activeBoardMeta.boardImageUrl || '',
                    (resolved) => applyResolvedBoardArt(targetBoardId, resolved),
                    { force: true }
                  );
                }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                <div>
                  <label
                    htmlFor="mb-virtual-width"
                    style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '2px' }}
                  >
                    Virtual Width
                  </label>
                  <BufferedNumberInput
                    id="mb-virtual-width"
                    className="input"
                    min={MIN_VIRTUAL_DIM}
                    max={MAX_VIRTUAL_DIM}
                    disabled={isReadOnly}
                    aria-describedby="mb-virtual-dims-hint"
                    value={activeBoardMeta.virtualWidth}
                    onCommit={(nextWidth) =>
                      onDispatch({
                        type: 'update_board',
                        boardId: activeBoard.id,
                        canvasUpdates: { virtualWidth: nextWidth },
                      })
                    }
                  />
                </div>
                <div>
                  <label
                    htmlFor="mb-virtual-height"
                    style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '2px' }}
                  >
                    Virtual Height
                  </label>
                  <BufferedNumberInput
                    id="mb-virtual-height"
                    className="input"
                    min={MIN_VIRTUAL_DIM}
                    max={MAX_VIRTUAL_DIM}
                    disabled={isReadOnly}
                    aria-describedby="mb-virtual-dims-hint"
                    value={activeBoardMeta.virtualHeight}
                    onCommit={(nextHeight) =>
                      onDispatch({
                        type: 'update_board',
                        boardId: activeBoard.id,
                        canvasUpdates: { virtualHeight: nextHeight },
                      })
                    }
                  />
                </div>
              </div>
              <div id="mb-virtual-dims-hint" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {MIN_VIRTUAL_DIM.toLocaleString()}–{MAX_VIRTUAL_DIM.toLocaleString()} px. Press Enter or click outside to apply.
              </div>
            </div>

            <BackdropColorField
              id="mb-canvas-backdrop-color"
              label="Board Backdrop Colour (Optional)"
              helpText="Overrides the area behind this board when zoomed out (great for blending with board edge colours). Leave blank to inherit the event default or active webpage theme."
              value={activeBoardMeta.canvasBackgroundColor ?? null}
              placeholder="Auto (Event / Theme)"
              fallbackSwatchColor={eventDefaultBackdropColor ?? '#0f172a'}
              disabled={isReadOnly}
              onChange={(nextColor) =>
                onDispatch({
                  type: 'update_board',
                  boardId: activeBoard.id,
                  canvasUpdates: { canvasBackgroundColor: nextColor },
                })
              }
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>
                  Cover Image (Optional)
                </label>
                <input
                  type="text"
                  className="input"
                  disabled={isReadOnly}
                  placeholder="Spoiler-safe teaser..."
                  value={activeBoard.coverImageUrl || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    boardArtResolver.markFieldInput('coverImageUrl', val);
                    onDispatch({
                      type: 'update_board',
                      boardId: activeBoard.id,
                      updates: { coverImageUrl: val || null },
                    });
                  }}
                  onBlur={(e) => resolveAuxImageOnBlur(e.target.value, 'coverImageUrl')}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>
                  Censored Board (Optional)
                  <HelpTip
                    label="About censored board image"
                    text="Shown when players click a locked board tab. Leave blank to hide board artwork completely until unlocked."
                  />
                </label>
                <input
                  type="text"
                  className="input"
                  disabled={isReadOnly}
                  placeholder="Blank = no board shown"
                  value={activeBoard.censoredBoardImageUrl || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    boardArtResolver.markFieldInput('censoredBoardImageUrl', val);
                    onDispatch({
                      type: 'update_board',
                      boardId: activeBoard.id,
                      updates: { censoredBoardImageUrl: val || null },
                    });
                  }}
                  onBlur={(e) => resolveAuxImageOnBlur(e.target.value, 'censoredBoardImageUrl')}
                />
              </div>
            </div>
          </div>

          {/* Right Column: Unlock Conditions */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontSize: '0.84rem', fontWeight: 700, display: 'flex', alignItems: 'center' }}>
              <span>Board Unlock Conditions</span>
              <HelpTip
                label="About board unlock conditions"
                text="Teams unlock this board automatically once any OR-group is met. Controlled by 'Board Unlocks Require Verified' in Event Rules."
              />
            </div>

            {activeBoard.order === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                The first board is always unlocked from the start of the event.
              </div>
            ) : (
              <ConditionBuilder
                value={activeBoard.unlockConditions || []}
                boards={boards}
                tiles={allTiles}
                tileOrder={allTileOrder}
                scoringMode={scoringMode}
                isReadOnly={isReadOnly}
                emptyLabel="No unlock conditions set (this board is unlocked immediately)."
                onChange={(next) =>
                  onDispatch({
                    type: 'update_board',
                    boardId: activeBoard.id,
                    updates: { unlockConditions: next },
                  })
                }
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
