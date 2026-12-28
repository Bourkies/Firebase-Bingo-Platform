import React, { useEffect, useId, useRef, useState } from 'react';
import { Crosshair, Search, X } from 'lucide-react';
import { TILE_STATUS_META, normalizeTileStatus, resolveTileStyle } from '../../domain/tileStyle';
import { resolveTileIdentityStamp } from '../../utils/tileIconStamp';
import type { BoardTileSearchResult } from '../../utils/boardViewport';
import type { EventConfig, TileDefinition, TileProgressStatus } from '../../types';
import { TileIdentityEmblem } from './TileIdentityEmblem';

export interface BoardTileSearchProps {
  query: string;
  onQueryChange: (next: string) => void;
  results: Array<BoardTileSearchResult<TileDefinition, TileProgressStatus>>;
  config: EventConfig;
  isMultiBoard: boolean;
  activeBoardId: string;
  isCensored: boolean;
  hidePoints: boolean;
  canClickLockedTiles: boolean;
  onFocusSearch: () => void;
  onOpenTile: (result: BoardTileSearchResult<TileDefinition, TileProgressStatus>) => void;
  onLocateTile: (result: BoardTileSearchResult<TileDefinition, TileProgressStatus>) => void;
  onHoverTileId: (tileId: string | null) => void;
}

export const BoardTileSearch: React.FC<BoardTileSearchProps> = ({
  query,
  onQueryChange,
  results,
  config,
  isMultiBoard,
  activeBoardId,
  isCensored,
  hidePoints,
  canClickLockedTiles,
  onFocusSearch,
  onOpenTile,
  onLocateTile,
  onHoverTileId,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const trimmed = query.trim();
  const showPopover = isOpen && trimmed.length > 0;

  useEffect(() => {
    setActiveIndex(-1);
  }, [trimmed]);

  useEffect(() => {
    if (!showPopover) {
      onHoverTileId(null);
      return;
    }
    const handleOutsideClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        onHoverTileId(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showPopover, onHoverTileId]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      onHoverTileId(null);
      inputRef.current?.blur();
      return;
    }
    if (!showPopover || results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && results[activeIndex]) {
      e.preventDefault();
      const target = results[activeIndex];
      const locked = target.status === 'locked' && !canClickLockedTiles;
      if (locked) {
        onLocateTile(target);
      } else {
        onOpenTile(target);
      }
      setIsOpen(false);
      onHoverTileId(null);
    }
  };

  return (
    <div ref={wrapRef} className="board-search-wrap">
      <Search size={13} className="board-footer-search-icon" aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        className="input board-search-input"
        role="combobox"
        aria-expanded={showPopover}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        aria-label={isCensored ? 'Find tile by ID' : 'Find tile across visible boards'}
        placeholder={isCensored ? 'Find tile ID...' : 'Find tile...'}
        value={query}
        onFocus={() => {
          onFocusSearch();
          setIsOpen(true);
        }}
        onChange={(e) => {
          onFocusSearch();
          onQueryChange(e.target.value);
          setIsOpen(true);
        }}
        onKeyDown={handleKeyDown}
      />

      {trimmed.length > 0 && (
        <div className="board-search-adornments">
          <span
            className={`board-search-count${results.length === 0 ? ' is-empty' : ''}`}
            aria-live="polite"
          >
            {results.length}
          </span>
          <button
            type="button"
            className="board-search-clear"
            aria-label="Clear tile search"
            title="Clear search"
            onClick={() => {
              onQueryChange('');
              setIsOpen(false);
              onHoverTileId(null);
              inputRef.current?.focus();
            }}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {showPopover && (
        <div className="board-search-popover">
          <div className="board-search-popover-head">
            <span>
              <strong>{results.length}</strong> match{results.length === 1 ? '' : 'es'}
            </span>
            <span>Click to open • Locate to ping</span>
          </div>

          <div id={listId} role="listbox" className="board-search-list">
            {results.length === 0 ? (
              <div className="board-search-empty">
                No visible tiles match &ldquo;{trimmed}&rdquo;.
              </div>
            ) : (
              results.map((result, idx) => {
                const { tile, status, boardId, boardTitle, plainDescription } = result;
                const canonical = normalizeTileStatus(status) ?? 'locked';
                const statusMeta = TILE_STATUS_META[canonical];
                const resolved = resolveTileStyle(tile, status, config);
                const dotColor =
                  resolved.fillOpacity > 0.05
                    ? resolved.rawFillColor
                    : resolved.strokeColor !== 'transparent'
                      ? resolved.strokeColor
                      : statusMeta.textColor;
                const identityStamp = !isCensored ? resolveTileIdentityStamp(tile) : null;
                const isLockedBlocked = status === 'locked' && !canClickLockedTiles;
                const displayName = isCensored ? 'Censored' : tile.name || 'Unnamed Tile';

                return (
                  <div
                    key={`${boardId}:${tile.id}`}
                    role="option"
                    aria-selected={idx === activeIndex}
                    className={`board-search-row${idx === activeIndex ? ' is-active' : ''}`}
                    onMouseEnter={() => {
                      setActiveIndex(idx);
                      if (boardId === activeBoardId) {
                        onHoverTileId(tile.id);
                      }
                    }}
                    onMouseLeave={() => onHoverTileId(null)}
                  >
                    <button
                      type="button"
                      className="board-search-row-main"
                      disabled={isLockedBlocked}
                      title={
                        isLockedBlocked
                          ? 'Locked tile — use Locate on the right to find it on the board'
                          : `Open ${tile.id}`
                      }
                      onClick={() => {
                        onOpenTile(result);
                        setIsOpen(false);
                        onHoverTileId(null);
                      }}
                    >
                      <span
                        className="board-search-dot"
                        style={{ backgroundColor: dotColor }}
                        aria-hidden="true"
                      />
                      {identityStamp && (
                        <TileIdentityEmblem stamp={identityStamp} size={22} />
                      )}
                      <span className="board-search-row-text">
                        <span className="board-search-row-title">
                          {displayName}
                          {!isCensored && !hidePoints && tile.points > 0 && (
                            <span className="board-search-row-pts"> ({tile.points} pts)</span>
                          )}
                        </span>
                        <span className="board-search-row-meta">
                          <code>{tile.id}</code>
                          <span style={{ color: statusMeta.textColor, fontWeight: 700 }}>
                            {statusMeta.shortLabel}
                          </span>
                          {isMultiBoard && (
                            <span className="badge badge-submitted" style={{ padding: '0 6px', fontSize: '0.65rem' }}>
                              {boardTitle}
                            </span>
                          )}
                        </span>
                        {!isCensored && plainDescription && (
                          <span className="board-search-row-desc">{plainDescription}</span>
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="board-search-locate-btn"
                      title={`Jump & highlight ${tile.id} on the board`}
                      aria-label={`Locate ${tile.id} on board`}
                      onClick={() => {
                        onLocateTile(result);
                        setIsOpen(false);
                        onHoverTileId(null);
                      }}
                    >
                      <Crosshair size={15} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
