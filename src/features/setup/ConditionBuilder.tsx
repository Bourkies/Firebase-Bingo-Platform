import React, { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { getTileBoardId } from '../../domain/conditions';
import type {
  BoardIndexEntry,
  ConditionClause,
  ConditionExpression,
  ScoringMode,
  TileDefinition,
} from '../../types';

export interface ConditionBuilderProps {
  value: ConditionExpression;
  boards: BoardIndexEntry[];
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
  scoringMode: ScoringMode;
  excludeTileId?: string;
  isReadOnly: boolean;
  emptyLabel?: string;
  onChange: (next: ConditionExpression) => void;
}

type ClauseDraftType = 'tile' | 'board_points' | 'board_tiles' | 'all_standard_tiles';

export const ConditionBuilder: React.FC<ConditionBuilderProps> = ({
  value,
  boards,
  tiles,
  tileOrder,
  scoringMode,
  excludeTileId,
  isReadOnly,
  emptyLabel = 'No conditions set (unlocked automatically).',
  onChange,
}) => {
  const isMultiBoard = boards.length > 1;
  const defaultBoardId = boards[0]?.id || 'board_1';
  const boardTitleById = useMemo(
    () => new Map(boards.map((b) => [b.id, b.title || b.id])),
    [boards]
  );

  const selectableTileIds = useMemo(
    () => tileOrder.filter((id) => id !== excludeTileId && Boolean(tiles[id])),
    [tileOrder, excludeTileId, tiles]
  );

  const [pendingGroup, setPendingGroup] = useState(false);
  const [newClauseType, setNewClauseType] = useState<ClauseDraftType>('tile');
  const [selectedTileId, setSelectedTileId] = useState<string>('');
  const [selectedBoardIds, setSelectedBoardIds] = useState<string[]>([]);
  const [thresholdStr, setThresholdStr] = useState<string>('10');

  const groups = value || [];

  const toggleBoardPick = (bid: string) => {
    setSelectedBoardIds((prev) =>
      prev.includes(bid) ? prev.filter((id) => id !== bid) : [...prev, bid]
    );
  };

  const buildClauseFromDraft = (): ConditionClause | null => {
    if (newClauseType === 'tile') {
      const target = selectedTileId || selectableTileIds[0];
      if (!target) return null;
      return { type: 'tile', tileId: target };
    }
    if (newClauseType === 'board_points') {
      const picked = selectedBoardIds.length > 0 ? selectedBoardIds : [defaultBoardId];
      const minPoints = Math.max(0, Number(thresholdStr) || 0);
      return { type: 'board_points', boardIds: picked, minPoints };
    }
    if (newClauseType === 'board_tiles') {
      const picked = selectedBoardIds.length > 0 ? selectedBoardIds : [defaultBoardId];
      const minTiles = Math.max(1, Math.round(Number(thresholdStr) || 1));
      return { type: 'board_tiles', boardIds: picked, minTiles };
    }
    const targetBoard = selectedBoardIds[0] || defaultBoardId;
    return { type: 'all_standard_tiles', boardId: targetBoard };
  };

  const handleAddClauseToGroup = (groupIndex: number) => {
    if (isReadOnly) return;
    const clause = buildClauseFromDraft();
    if (!clause) return;

    const nextGroups = groups.map((g) => ({ allOf: [...(g.allOf || [])] }));
    if (groupIndex >= nextGroups.length) {
      nextGroups.push({ allOf: [clause] });
    } else {
      nextGroups[groupIndex].allOf.push(clause);
    }
    onChange(nextGroups);
    setPendingGroup(false);
    setSelectedTileId('');
  };

  const handleRemoveClause = (groupIndex: number, clauseIndex: number) => {
    if (isReadOnly) return;
    const nextGroups = groups
      .map((g, gIdx) =>
        gIdx === groupIndex
          ? { allOf: (g.allOf || []).filter((_, cIdx) => cIdx !== clauseIndex) }
          : g
      )
      .filter((g) => (g.allOf || []).length > 0);
    onChange(nextGroups);
  };

  const handleUpdateClause = (
    groupIndex: number,
    clauseIndex: number,
    updated: ConditionClause
  ) => {
    if (isReadOnly) return;
    const nextGroups = groups.map((g, gIdx) =>
      gIdx === groupIndex
        ? {
            allOf: (g.allOf || []).map((c, cIdx) =>
              cIdx === clauseIndex ? updated : c
            ),
          }
        : g
    );
    onChange(nextGroups);
  };

  const renderClauseLabel = (clause: ConditionClause) => {
    if (clause.type === 'tile') {
      const tile = tiles[clause.tileId];
      if (!tile) return `Missing tile #${clause.tileId}`;
      const prefix = isMultiBoard
        ? `[${boardTitleById.get(getTileBoardId(tile, defaultBoardId)) || 'Board'}] `
        : '';
      return `${prefix}#${clause.tileId} — ${tile.name || 'Unnamed'}`;
    }
    if (clause.type === 'board_points') {
      const names = clause.boardIds
        .map((id) => boardTitleById.get(id) || id)
        .join(' + ');
      return `Points: ${names} ≥ ${clause.minPoints}`;
    }
    if (clause.type === 'board_tiles') {
      const names = clause.boardIds
        .map((id) => boardTitleById.get(id) || id)
        .join(' + ');
      return `Tiles: ${names} ≥ ${clause.minTiles}`;
    }
    return `All standard tiles on ${boardTitleById.get(clause.boardId) || clause.boardId}`;
  };

  const renderAddControls = (targetGroupIndex: number) => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        padding: '6px',
        borderRadius: '6px',
        backgroundColor: 'rgba(15, 23, 42, 0.25)',
      }}
    >
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          className="input"
          style={{ width: 'auto', fontSize: '0.74rem', padding: '3px 6px' }}
          disabled={isReadOnly}
          value={newClauseType}
          aria-label="Condition clause type"
          onChange={(e) => {
            const nextType = e.target.value as ClauseDraftType;
            setNewClauseType(nextType);
            if (nextType === 'board_tiles') setThresholdStr('5');
            if (nextType === 'board_points') setThresholdStr('10');
          }}
        >
          <option value="tile">Tile Completed</option>
          {scoringMode !== 'tile_count' && (
            <option value="board_points">Board Points Sum</option>
          )}
          <option value="board_tiles">Board Tile Count</option>
          <option value="all_standard_tiles">All Standard Tiles</option>
        </select>

        {newClauseType === 'tile' && (
          <select
            className="input"
            style={{ flex: '1 1 160px', fontSize: '0.74rem', padding: '3px 6px' }}
            disabled={isReadOnly || selectableTileIds.length === 0}
            value={selectedTileId || selectableTileIds[0] || ''}
            aria-label="Select tile condition"
            onChange={(e) => setSelectedTileId(e.target.value)}
          >
            {selectableTileIds.length === 0 && <option value="">No tiles yet</option>}
            {selectableTileIds.map((id) => {
              const t = tiles[id];
              const boardPrefix = isMultiBoard
                ? `[${boardTitleById.get(getTileBoardId(t, defaultBoardId)) || 'Board'}] `
                : '';
              return (
                <option key={id} value={id}>
                  {boardPrefix}#{id} — {t.name || 'Unnamed'}
                </option>
              );
            })}
          </select>
        )}

        {(newClauseType === 'board_points' || newClauseType === 'board_tiles') && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.74rem' }}>
            <span>≥</span>
            <input
              type="number"
              className="input"
              style={{ width: '74px', fontSize: '0.74rem', padding: '3px 6px' }}
              min={newClauseType === 'board_tiles' ? 1 : 0}
              disabled={isReadOnly}
              value={thresholdStr}
              onChange={(e) => setThresholdStr(e.target.value)}
            />
            <span>{newClauseType === 'board_points' ? 'pts' : 'tiles'}</span>
          </label>
        )}

        <button
          type="button"
          className="btn btn-secondary"
          style={{ fontSize: '0.72rem', padding: '3px 8px' }}
          disabled={isReadOnly || (newClauseType === 'tile' && selectableTileIds.length === 0)}
          onClick={() => handleAddClauseToGroup(targetGroupIndex)}
        >
          <Plus size={12} />
          <span>Add</span>
        </button>
      </div>

      {newClauseType !== 'tile' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '0.72rem' }}>
          {boards.map((b) => {
            const activeList = selectedBoardIds.length > 0 ? selectedBoardIds : [defaultBoardId];
            const isChecked =
              newClauseType === 'all_standard_tiles'
                ? activeList[0] === b.id
                : activeList.includes(b.id);
            return (
              <label key={b.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                <input
                  type={newClauseType === 'all_standard_tiles' ? 'radio' : 'checkbox'}
                  checked={isChecked}
                  disabled={isReadOnly}
                  onChange={() => {
                    if (newClauseType === 'all_standard_tiles') {
                      setSelectedBoardIds([b.id]);
                    } else {
                      toggleBoardPick(b.id);
                    }
                  }}
                />
                <span>{b.title}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {groups.length === 0 && !pendingGroup && (
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{emptyLabel}</div>
      )}

      {groups.map((group, gIdx) => (
        <div
          key={gIdx}
          style={{
            padding: '8px',
            borderRadius: '6px',
            backgroundColor: 'rgba(0,0,0,0.2)',
            border: '1px dashed var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <span style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontWeight: 700 }}>
            {gIdx === 0 ? 'ALL of:' : 'OR ALL of:'}
          </span>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {(group.allOf || []).map((clause, cIdx) => (
              <div
                key={cIdx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px',
                  padding: '4px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.75rem',
                }}
              >
                <span style={{ flex: 1 }}>{renderClauseLabel(clause)}</span>
                {(clause.type === 'board_points' || clause.type === 'board_tiles') && (
                  <input
                    type="number"
                    className="input"
                    style={{ width: '64px', padding: '1px 4px', fontSize: '0.72rem' }}
                    min={clause.type === 'board_tiles' ? 1 : 0}
                    disabled={isReadOnly}
                    aria-label="Update threshold"
                    value={clause.type === 'board_points' ? clause.minPoints : clause.minTiles}
                    onChange={(e) => {
                      const num = Math.max(
                        clause.type === 'board_tiles' ? 1 : 0,
                        clause.type === 'board_tiles'
                          ? Math.round(Number(e.target.value) || 1)
                          : Number(e.target.value) || 0
                      );
                      handleUpdateClause(
                        gIdx,
                        cIdx,
                        clause.type === 'board_points'
                          ? { ...clause, minPoints: num }
                          : { ...clause, minTiles: num }
                      );
                    }}
                  />
                )}
                <button
                  type="button"
                  disabled={isReadOnly}
                  aria-label="Remove condition"
                  onClick={() => handleRemoveClause(gIdx, cIdx)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '2px',
                    color: 'var(--text-muted)',
                    display: 'inline-flex',
                  }}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>

          {!isReadOnly && renderAddControls(gIdx)}
        </div>
      ))}

      {pendingGroup && !isReadOnly && (
        <div
          style={{
            padding: '8px',
            borderRadius: '6px',
            backgroundColor: 'rgba(0,0,0,0.16)',
            border: '1px dashed var(--accent-primary)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontWeight: 700 }}>
              {groups.length === 0 ? 'ALL of:' : 'OR ALL of:'}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ padding: '2px' }}
              onClick={() => setPendingGroup(false)}
              aria-label="Cancel group"
            >
              <X size={12} />
            </button>
          </div>
          {renderAddControls(groups.length)}
        </div>
      )}

      {!isReadOnly && !pendingGroup && (
        <div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ fontSize: '0.72rem', padding: '3px 8px' }}
            onClick={() => setPendingGroup(true)}
          >
            <Plus size={12} />
            <span>{groups.length === 0 ? 'Add Condition' : 'OR Group'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
