import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Eye,
  Lock,
  Unlock,
} from 'lucide-react';
import { TeamIcon } from '../ui/TeamSwatch';
import { TeamPicker } from '../ui/TeamPicker';
import {
  hasIndependentWideCrop,
  resolveTeamImageStyle,
  type ResolvedTeamColors,
} from '../../domain/teamColors';
import { formatVisibleBoardTitle } from '../../domain/visibilityProjection';
import { BOARD_HERO_COLLAPSE_BREAKPOINT_PX } from '../../utils/boardViewport';
import type { BoardIndexEntry, TeamDefinition } from '../../types';

export interface BoardHeroCountdown {
  label: string;
  value: string;
  tone: string;
}

export interface BoardHeroBoardMeta {
  score: number;
  tilesDone: number;
  target: { kind: 'points' | 'tiles'; target: number } | null;
  hasSavedZoom: boolean;
  needsActionCount?: number;
}

export interface BoardHeroProps {
  activeTeam: TeamDefinition | null;
  activeTeamColors: ResolvedTeamColors;
  isOwnTeam: boolean;
  captainNames: string[];
  visibleTeams: TeamDefinition[];
  effectiveTeamId: string | null;
  userTeamId: string | null;
  isTeamLockedToOwn: boolean;
  onSelectTeam: (teamId: string) => void;
  teamSubtitleById: Record<string, string>;
  boards: BoardIndexEntry[];
  activeBoard: BoardIndexEntry;
  activeBoardTitle: string;
  unlockedBoardIdsSet: Set<string>;
  boardMetaById: Record<string, BoardHeroBoardMeta>;
  onSelectBoard: (boardId: string) => void;
  showBoardPoints: boolean;
  useTilePoints: boolean;
  scoreSummaryText: string;
  compactScoreText: string;
  isAdminGodView: boolean;
  countdownBanner: BoardHeroCountdown | null;
  needsActionCount: number;
  onFilterNeedsAction: () => void;
  eventFallbackTitle: string;
}

interface BoardPickerPillProps {
  boards: BoardIndexEntry[];
  activeBoard: BoardIndexEntry;
  activeBoardTitle: string;
  unlockedBoardIdsSet: Set<string>;
  boardMetaById: Record<string, BoardHeroBoardMeta>;
  showBoardPoints: boolean;
  useTilePoints: boolean;
  onSelectBoard: (boardId: string) => void;
}

const BoardPickerPill: React.FC<BoardPickerPillProps> = ({
  boards,
  activeBoard,
  activeBoardTitle,
  unlockedBoardIdsSet,
  boardMetaById,
  showBoardPoints,
  useTilePoints,
  onSelectBoard,
}) => {
  const autoId = useId();
  const panelId = `${autoId}-board-picker`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [useFallbackFixed, setUseFallbackFixed] = useState(false);

  const isActiveUnlocked = unlockedBoardIdsSet.has(activeBoard.id);
  const hasOtherBoardNeedsAction = boards.some(
    (b) => b.id !== activeBoard.id && (boardMetaById[b.id]?.needsActionCount ?? 0) > 0
  );

  const positionMenu = useCallback(() => {
    const triggerEl = triggerRef.current;
    const popEl = popoverRef.current;
    if (!triggerEl || !popEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;
    const menuWidth = Math.min(Math.max(rect.width, 250), Math.min(320, vw - pad * 2));
    const maxHeight = Math.min(340, vh - pad * 2);

    popEl.style.width = `${menuWidth}px`;
    popEl.style.maxHeight = `${maxHeight}px`;

    let left = rect.right - menuWidth;
    if (left + menuWidth > vw - pad) left = Math.max(pad, vw - pad - menuWidth);
    if (left < pad) left = pad;

    const measuredHeight = Math.min(popEl.scrollHeight || 240, maxHeight);
    const spaceBelow = vh - rect.bottom - pad - 6;
    const spaceAbove = rect.top - pad - 6;
    const top =
      spaceBelow >= Math.min(measuredHeight, 160) || spaceBelow >= spaceAbove
        ? Math.min(rect.bottom + 6, vh - pad - Math.min(measuredHeight, maxHeight))
        : Math.max(pad, rect.top - 6 - measuredHeight);

    popEl.style.left = `${Math.round(left)}px`;
    popEl.style.top = `${Math.round(top)}px`;
  }, []);

  const closeMenu = useCallback(() => {
    const popEl = popoverRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (popEl && typeof popEl.hidePopover === 'function') {
      try {
        if (popEl.matches(':popover-open')) popEl.hidePopover();
      } catch {
        // Ignore browser popover state errors
      }
    }
    setIsOpen(false);
  }, []);

  const openMenu = useCallback(() => {
    const popEl = popoverRef.current as (HTMLDivElement & { showPopover?: () => void }) | null;
    if (popEl && typeof popEl.showPopover === 'function') {
      setUseFallbackFixed(false);
      try {
        if (!popEl.matches(':popover-open')) popEl.showPopover();
      } catch {
        setUseFallbackFixed(true);
      }
    } else {
      setUseFallbackFixed(true);
    }
    setIsOpen(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const raf = window.requestAnimationFrame(() => positionMenu());
    const handleViewportChange = () => positionMenu();
    const handleScroll = (e: Event) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) {
        return;
      }
      closeMenu();
    };
    const handleOutsideClick = (e: MouseEvent) => {
      if (!useFallbackFixed) return;
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      closeMenu();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenu();
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleScroll, true);
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleScroll, true);
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, positionMenu, closeMenu, useFallbackFixed]);

  useEffect(() => {
    const popEl = popoverRef.current;
    if (!popEl) return;
    const onToggle = (e: Event) => {
      const nextState = (e as Event & { newState?: string }).newState;
      if (nextState === 'closed') setIsOpen(false);
      else if (nextState === 'open') {
        setIsOpen(true);
        positionMenu();
      }
    };
    popEl.addEventListener('toggle', onToggle);
    return () => popEl.removeEventListener('toggle', onToggle);
  }, [positionMenu]);

  return (
    <div className="team-picker-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="bp-board-pill-btn"
        aria-expanded={isOpen}
        aria-controls={panelId}
        title="Switch board"
        onClick={() => (isOpen ? closeMenu() : openMenu())}
      >
        {isActiveUnlocked ? (
          <Unlock size={13} style={{ flexShrink: 0, color: 'var(--accent-primary)' }} />
        ) : (
          <Lock size={13} style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
        )}
        <span className="bp-board-pill-label">
          {activeBoard.order + 1}. {activeBoardTitle}
        </span>
        {hasOtherBoardNeedsAction && (
          <span
            className="board-picker-action-dot"
            title="Another board has tiles requiring action"
            aria-label="Another board has tiles requiring action"
          />
        )}
        <ChevronDown
          size={13}
          style={{
            flexShrink: 0,
            color: 'var(--text-muted)',
            transform: isOpen ? 'rotate(180deg)' : undefined,
            transition: 'transform 0.14s ease',
          }}
        />
      </button>

      <div
        ref={popoverRef}
        id={panelId}
        {...({ popover: 'auto' } as React.HTMLAttributes<HTMLDivElement>)}
        className={`team-picker-popover${useFallbackFixed && isOpen ? ' is-fallback-open' : ''}`}
      >
        <div className="team-picker-section-label">Boards</div>
        {boards.map((board) => {
          const isUnlocked = unlockedBoardIdsSet.has(board.id);
          const isCurrent = board.id === activeBoard.id;
          const label = formatVisibleBoardTitle(board, isUnlocked);
          const meta = boardMetaById[board.id];
          const progressText =
            isUnlocked && meta
              ? useTilePoints && showBoardPoints
                ? `${meta.score}${meta.target?.kind === 'points' ? `/${meta.target.target}` : ''} pts`
                : `${meta.tilesDone}${meta.target?.kind === 'tiles' ? `/${meta.target.target}` : ''} tiles`
              : 'Locked';

          return (
            <button
              key={board.id}
              type="button"
              className={`team-picker-option${isCurrent ? ' is-selected' : ''}${!isUnlocked && !isCurrent ? ' board-picker-option--locked' : ''}`}
              onClick={() => {
                onSelectBoard(board.id);
                closeMenu();
                triggerRef.current?.focus();
              }}
            >
              <span className="team-picker-option-main">
                {isUnlocked ? (
                  <Unlock size={13} style={{ flexShrink: 0, color: isCurrent ? 'var(--accent-primary)' : 'var(--text-secondary)' }} />
                ) : (
                  <Lock size={13} style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
                )}
                <span className="team-picker-option-label">
                  {board.order + 1}. {label}
                </span>
                {meta?.hasSavedZoom && !isCurrent && (
                  <span
                    className="board-picker-zoom-dot"
                    title="Saved zoom position"
                    aria-hidden="true"
                  />
                )}
              </span>
              <span className="team-picker-option-end">
                {(meta?.needsActionCount ?? 0) > 0 && (
                  <span
                    className="board-picker-action-badge"
                    title={`${meta!.needsActionCount} Needs Action on this board`}
                    aria-label={`${meta!.needsActionCount} needs action on this board`}
                  >
                    {meta!.needsActionCount}
                  </span>
                )}
                {isCurrent ? (
                  <span className="board-picker-active-badge">Active</span>
                ) : !isUnlocked ? (
                  <span className="board-picker-locked-badge">Locked</span>
                ) : (
                  <span className="team-picker-option-meta">{progressText}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const BoardHero: React.FC<BoardHeroProps> = ({
  activeTeam,
  activeTeamColors,
  isOwnTeam,
  captainNames,
  visibleTeams,
  effectiveTeamId,
  userTeamId,
  isTeamLockedToOwn,
  onSelectTeam,
  teamSubtitleById,
  boards,
  activeBoard,
  activeBoardTitle,
  unlockedBoardIdsSet,
  boardMetaById,
  onSelectBoard,
  showBoardPoints,
  useTilePoints,
  scoreSummaryText,
  compactScoreText,
  isAdminGodView,
  countdownBanner,
  needsActionCount,
  onFilterNeedsAction,
  eventFallbackTitle,
}) => {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [popoverCloseSignal, setPopoverCloseSignal] = useState(0);

  const trimmedBannerUrl = activeTeam?.bannerUrl?.trim() || '';
  useEffect(() => {
    setBannerImgFailed(false);
  }, [trimmedBannerUrl]);

  useEffect(() => {
    const node = shellRef.current;
    if (!node) return;

    const measure = () => {
      const next = Math.round(node.clientWidth);
      if (next > 0) {
        setContainerWidth((prev) => (prev === next ? prev : next));
      }
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(() => measure());
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const isCollapsed = containerWidth > 0 && containerWidth <= BOARD_HERO_COLLAPSE_BREAKPOINT_PX;
  const isMultiBoard = boards.length > 1;
  const hasBannerImage = Boolean(trimmedBannerUrl) && !bannerImgFailed;
  const hasWideCrop = hasIndependentWideCrop(activeTeam?.bannerCrop);
  const imgStyle = resolveTeamImageStyle(
    activeTeam?.bannerCrop,
    hasWideCrop ? containerWidth : undefined
  );

  const fallbackBgStyle: React.CSSProperties = {
    background: activeTeam
      ? `linear-gradient(125deg, color-mix(in srgb, ${activeTeamColors.primary} 56%, #0f172a) 0%, color-mix(in srgb, ${activeTeamColors.secondary} 44%, #0f172a) 100%)`
      : 'linear-gradient(125deg, color-mix(in srgb, var(--accent-primary) 28%, var(--bg-surface-elevated)) 0%, var(--bg-surface) 100%)',
  };

  const heroOwnStyle = isOwnTeam && activeTeam
    ? ({
        '--team-primary': activeTeamColors.primary,
        '--team-secondary': activeTeamColors.secondary,
      } as React.CSSProperties)
    : undefined;

  const displayName = activeTeam ? activeTeam.name : activeBoardTitle;
  const watermarkLabel = activeTeam ? activeTeam.name : eventFallbackTitle;

  const collapsedPopoverHeader = (
    <div
      className="board-hero-popover-summary"
      style={
        isOwnTeam && activeTeam
          ? {
              borderColor: `color-mix(in srgb, ${activeTeamColors.primary} 48%, var(--border-subtle))`,
            }
          : undefined
      }
    >
      <div className="board-hero-popover-summary-row">
        {activeTeam && <TeamIcon team={activeTeam} size={34} />}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '0.88rem', lineHeight: 1.2 }}>{displayName}</strong>
            {activeTeam && (
              <span
                className="board-hero-role-pill"
                style={
                  isOwnTeam
                    ? {
                        background: `color-mix(in srgb, ${activeTeamColors.primary} 22%, transparent)`,
                        borderColor: `color-mix(in srgb, ${activeTeamColors.primary} 55%, transparent)`,
                        color: 'var(--text-primary)',
                      }
                    : undefined
                }
              >
                {isOwnTeam ? 'Your Team' : 'Rival'}
              </span>
            )}
            {isAdminGodView && (
              <span className="badge badge-verified" style={{ padding: '1px 6px', fontSize: '0.62rem' }}>
                <Eye size={10} /> God View
              </span>
            )}
          </div>
          {captainNames.length > 0 && (
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {captainNames.length > 1 ? 'Captains' : 'Captain'}: {captainNames.join(', ')}
            </div>
          )}
          <div
            style={{
              fontSize: '0.73rem',
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-primary)',
              marginTop: '3px',
            }}
          >
            {scoreSummaryText}
          </div>
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            {activeBoardTitle}
          </div>
          {countdownBanner && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '0.68rem',
                color: countdownBanner.tone,
                marginTop: '4px',
                fontWeight: 600,
              }}
            >
              <Clock size={11} />
              <span>
                {countdownBanner.label}: {countdownBanner.value}
              </span>
            </div>
          )}
        </div>
      </div>

      {isOwnTeam && needsActionCount > 0 && (
        <button
          type="button"
          className="board-hero-alert-action"
          onClick={() => {
            onFilterNeedsAction();
            setPopoverCloseSignal((c) => c + 1);
          }}
        >
          <AlertTriangle size={13} />
          <span>{needsActionCount} Needs Action</span>
        </button>
      )}
    </div>
  );

  return (
    <div ref={shellRef} className="board-hero-shell">
      <div
        className={`board-hero${isOwnTeam && activeTeam ? ' board-hero--own-wash' : ''}`}
        style={heroOwnStyle}
      >
        {/* Continuous fluid height banner box (identical above & below 900px: zero jump) */}
        <div className="board-hero-media">
          <div className="board-hero-backdrop" style={fallbackBgStyle} aria-hidden="true" />

          {!hasBannerImage && (
            <>
              <svg
                viewBox="0 0 900 200"
                preserveAspectRatio="xMidYMid slice"
                className="board-hero-fallback-svg"
                aria-hidden="true"
              >
                <path
                  d="M0 175 L160 80 L290 140 L430 50 L610 125 L760 65 L900 112 L900 200 L0 200 Z"
                  fill="#020617"
                />
                <circle
                  cx="760"
                  cy="48"
                  r="32"
                  fill={activeTeam ? activeTeamColors.secondary : 'var(--accent-primary)'}
                />
              </svg>
              <div
                className={`board-hero-watermark${isCollapsed ? ' is-collapsed' : ''}`}
                aria-hidden="true"
              >
                <span>{watermarkLabel}</span>
              </div>
            </>
          )}

          {hasBannerImage && (
            <img
              src={trimmedBannerUrl}
              alt={`${displayName} banner`}
              className="board-hero-img"
              style={imgStyle}
              onError={() => setBannerImgFailed(true)}
            />
          )}

          {/* Edge-feather gradient: top ~56% completely unfiltered */}
          <div className="board-hero-edge-feather" aria-hidden="true" />

          {isCollapsed ? (
            <div className="board-hero-overlay board-hero-overlay--collapsed">
              <div className="board-hero-left-collapsed">
                <TeamPicker
                  id="team-selector"
                  ariaLabel="Open team details and switch team"
                  teams={visibleTeams}
                  value={effectiveTeamId || ''}
                  onChange={onSelectTeam}
                  ownTeamId={userTeamId}
                  disabled={isTeamLockedToOwn}
                  emptyLabel={isTeamLockedToOwn && !userTeamId ? 'No Team Assigned' : 'No teams'}
                  subtitleByTeamId={teamSubtitleById}
                  triggerVariant="icon"
                  iconTriggerSize={40}
                  iconBadgeCount={isOwnTeam ? needsActionCount : 0}
                  align="start"
                  popoverHeader={collapsedPopoverHeader}
                  closeSignal={popoverCloseSignal}
                />
                {activeTeam && (
                  <span
                    className="board-hero-score-chip"
                    style={
                      isOwnTeam
                        ? {
                            borderColor: `color-mix(in srgb, ${activeTeamColors.primary} 60%, var(--border-strong))`,
                          }
                        : undefined
                    }
                  >
                    {compactScoreText}
                  </span>
                )}
              </div>

              {isMultiBoard && (
                <BoardPickerPill
                  boards={boards}
                  activeBoard={activeBoard}
                  activeBoardTitle={activeBoardTitle}
                  unlockedBoardIdsSet={unlockedBoardIdsSet}
                  boardMetaById={boardMetaById}
                  showBoardPoints={showBoardPoints}
                  useTilePoints={useTilePoints}
                  onSelectBoard={onSelectBoard}
                />
              )}
            </div>
          ) : (
            <div className="board-hero-overlay board-hero-overlay--expanded">
              <div className="board-hero-identity">
                {activeTeam && <TeamIcon team={activeTeam} size={40} />}
                <div className="board-hero-identity-text">
                  <div className="board-hero-title-row">
                    <h2 className="board-hero-title">{displayName}</h2>
                    {activeTeam && (
                      <span
                        className="board-hero-role-overlay"
                        style={
                          isOwnTeam
                            ? {
                                background: `color-mix(in srgb, ${activeTeamColors.primary} 34%, rgba(9, 13, 22, 0.7))`,
                                borderColor: `color-mix(in srgb, ${activeTeamColors.primary} 70%, transparent)`,
                              }
                            : undefined
                        }
                      >
                        {isOwnTeam ? 'Your Team' : 'Rival'}
                      </span>
                    )}
                    {isAdminGodView && (
                      <span className="badge badge-verified" style={{ padding: '2px 7px', fontSize: '0.66rem' }}>
                        <Eye size={11} /> God View
                      </span>
                    )}
                    {countdownBanner && (
                      <span
                        className="board-hero-countdown-pill"
                        style={{ borderColor: countdownBanner.tone, color: countdownBanner.tone }}
                      >
                        <Clock size={11} />
                        {countdownBanner.label}: {countdownBanner.value}
                      </span>
                    )}
                  </div>
                  <div className="board-hero-subtitle">
                    {captainNames.length > 0 && (
                      <>
                        <span>
                          {captainNames.length > 1 ? 'Captains' : 'Captain'}:{' '}
                          {captainNames.join(', ')}
                        </span>
                        <span aria-hidden="true">•</span>
                      </>
                    )}
                    {!isMultiBoard ? (
                      <span>{activeBoardTitle}</span>
                    ) : null}
                    {!isMultiBoard && activeTeam && <span aria-hidden="true">•</span>}
                    {activeTeam && <span>{scoreSummaryText}</span>}
                  </div>
                </div>
              </div>

              <div className="board-hero-actions">
                {isOwnTeam && needsActionCount > 0 && (
                  <button
                    type="button"
                    className="board-hero-action-alert-btn"
                    onClick={onFilterNeedsAction}
                  >
                    <AlertTriangle size={13} />
                    <span>{needsActionCount} Action</span>
                  </button>
                )}
                {isMultiBoard && (
                  <BoardPickerPill
                    boards={boards}
                    activeBoard={activeBoard}
                    activeBoardTitle={activeBoardTitle}
                    unlockedBoardIdsSet={unlockedBoardIdsSet}
                    boardMetaById={boardMetaById}
                    showBoardPoints={showBoardPoints}
                    useTilePoints={useTilePoints}
                    onSelectBoard={onSelectBoard}
                  />
                )}
                <TeamPicker
                  id="team-selector"
                  ariaLabel="Select team board"
                  teams={visibleTeams}
                  value={effectiveTeamId || ''}
                  onChange={onSelectTeam}
                  ownTeamId={userTeamId}
                  disabled={isTeamLockedToOwn}
                  emptyLabel={
                    isTeamLockedToOwn && !userTeamId ? 'No Team Assigned' : 'No teams available'
                  }
                  subtitleByTeamId={teamSubtitleById}
                  maxTriggerWidth="240px"
                  triggerVariant="frosted"
                  align="end"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
