import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Users } from 'lucide-react';
import { buildTeamVerticalBarGradient, resolveTeamColors } from '../../domain/teamColors';
import { TeamIcon } from './TeamSwatch';
import type { TeamDefinition } from '../../types';

export interface TeamPickerProps {
  id?: string;
  ariaLabel?: string;
  teams: TeamDefinition[];
  value: string;
  onChange: (value: string) => void;
  ownTeamId?: string | null;
  includeAllOption?: boolean;
  allOptionLabel?: string;
  disabled?: boolean;
  rankByTeamId?: Record<string, number>;
  subtitleByTeamId?: Record<string, string>;
  emptyLabel?: string;
  maxTriggerWidth?: string;
  triggerVariant?: 'default' | 'frosted' | 'icon';
  popoverHeader?: React.ReactNode;
  iconTriggerSize?: number;
  iconBadgeCount?: number;
  align?: 'start' | 'end';
  closeSignal?: number;
}

interface PickerOption {
  value: string;
  label: string;
  isAll: boolean;
  isOwn: boolean;
  team: TeamDefinition | null;
  meta: string | null;
}

export const TeamPicker: React.FC<TeamPickerProps> = ({
  id,
  ariaLabel = 'Select team',
  teams,
  value,
  onChange,
  ownTeamId = null,
  includeAllOption = false,
  allOptionLabel = 'All Teams',
  disabled = false,
  rankByTeamId,
  subtitleByTeamId,
  emptyLabel = 'No teams available',
  maxTriggerWidth = '240px',
  triggerVariant = 'default',
  popoverHeader = null,
  iconTriggerSize = 40,
  iconBadgeCount = 0,
  align = 'start',
  closeSignal = 0,
}) => {
  const autoId = useId();
  const listboxId = `${id || autoId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [useFallbackFixed, setUseFallbackFixed] = useState(false);

  const orderedOptions = useMemo<PickerOption[]>(() => {
    const opts: PickerOption[] = [];
    if (includeAllOption) {
      opts.push({
        value: 'all',
        label: allOptionLabel,
        isAll: true,
        isOwn: false,
        team: null,
        meta: null,
      });
    }

    const ownTeam = ownTeamId ? teams.find((t) => t.id === ownTeamId) ?? null : null;
    if (ownTeam) {
      const rank = rankByTeamId?.[ownTeam.id];
      const sub = subtitleByTeamId?.[ownTeam.id];
      opts.push({
        value: ownTeam.id,
        label: ownTeam.name,
        isAll: false,
        isOwn: true,
        team: ownTeam,
        meta: sub ?? (rank !== undefined ? `#${rank}` : null),
      });
    }

    for (const t of teams) {
      if (ownTeam && t.id === ownTeam.id) continue;
      const rank = rankByTeamId?.[t.id];
      const sub = subtitleByTeamId?.[t.id];
      opts.push({
        value: t.id,
        label: t.name,
        isAll: false,
        isOwn: false,
        team: t,
        meta: sub ?? (rank !== undefined ? `#${rank}` : null),
      });
    }

    return opts;
  }, [teams, ownTeamId, includeAllOption, allOptionLabel, rankByTeamId, subtitleByTeamId]);

  const selectedOption = useMemo(
    () => orderedOptions.find((o) => o.value === value) ?? orderedOptions[0] ?? null,
    [orderedOptions, value]
  );

  const positionMenu = useCallback(() => {
    const triggerEl = triggerRef.current;
    const popEl = popoverRef.current;
    if (!triggerEl || !popEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;
    const menuWidth = Math.min(
      Math.max(rect.width, popoverHeader ? 296 : 240),
      Math.min(340, vw - pad * 2)
    );
    const maxHeight = Math.min(popoverHeader ? 440 : 340, vh - pad * 2);

    popEl.style.width = `${menuWidth}px`;
    popEl.style.maxHeight = `${maxHeight}px`;

    let left = align === 'end' ? rect.right - menuWidth : rect.left;
    if (left + menuWidth > vw - pad) {
      left = Math.max(pad, vw - pad - menuWidth);
    }
    if (left < pad) left = pad;

    const measuredHeight = Math.min(popEl.scrollHeight || 260, maxHeight);
    const spaceBelow = vh - rect.bottom - pad - 6;
    const spaceAbove = rect.top - pad - 6;

    let top: number;
    if (spaceBelow >= Math.min(measuredHeight, 180) || spaceBelow >= spaceAbove) {
      top = Math.min(rect.bottom + 6, vh - pad - Math.min(measuredHeight, maxHeight));
    } else {
      top = Math.max(pad, rect.top - 6 - measuredHeight);
    }

    popEl.style.left = `${Math.round(left)}px`;
    popEl.style.top = `${Math.round(top)}px`;
  }, [align, popoverHeader]);

  const canOpenPopover = Boolean(popoverHeader) || (!disabled && orderedOptions.length > 0);
  const canSwitchTeam = !disabled && orderedOptions.length > 0;

  const closeMenu = useCallback(() => {
    const popEl = popoverRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (popEl && typeof popEl.hidePopover === 'function') {
      try {
        if (popEl.matches(':popover-open')) {
          popEl.hidePopover();
        }
      } catch {
        // Ignore browser popover state errors
      }
    }
    setIsOpen(false);
  }, []);

  const openMenu = useCallback(() => {
    if (!canOpenPopover) return;
    const popEl = popoverRef.current as (HTMLDivElement & { showPopover?: () => void }) | null;
    const selIdx = Math.max(
      0,
      orderedOptions.findIndex((o) => o.value === value)
    );
    setActiveIndex(selIdx);

    if (popEl && typeof popEl.showPopover === 'function') {
      setUseFallbackFixed(false);
      try {
        if (!popEl.matches(':popover-open')) {
          popEl.showPopover();
        }
      } catch {
        setUseFallbackFixed(true);
      }
    } else {
      setUseFallbackFixed(true);
    }
    setIsOpen(true);
  }, [canOpenPopover, orderedOptions, value]);

  const lastCloseSignalRef = useRef(closeSignal);
  useEffect(() => {
    if (closeSignal !== lastCloseSignalRef.current) {
      lastCloseSignalRef.current = closeSignal;
      closeMenu();
    }
  }, [closeSignal, closeMenu]);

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
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu();
    };

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleScroll, true);
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleScroll, true);
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen, positionMenu, closeMenu, useFallbackFixed]);

  useEffect(() => {
    const popEl = popoverRef.current;
    if (!popEl) return;
    const onToggle = (e: Event) => {
      const nextState = (e as Event & { newState?: string }).newState;
      if (nextState === 'closed') {
        setIsOpen(false);
      } else if (nextState === 'open') {
        setIsOpen(true);
        positionMenu();
      }
    };
    popEl.addEventListener('toggle', onToggle);
    return () => popEl.removeEventListener('toggle', onToggle);
  }, [positionMenu]);

  useEffect(() => {
    if (!isOpen) return;
    const optEl = popoverRef.current?.querySelector(`[data-opt-idx="${activeIndex}"]`) as
      | HTMLElement
      | null
      | undefined;
    optEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  const selectOption = (opt: PickerOption) => {
    onChange(opt.value);
    closeMenu();
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!canOpenPopover) return;
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (!canSwitchTeam) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
        triggerRef.current?.focus();
      } else if (e.key === 'Tab') {
        closeMenu();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % orderedOptions.length);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + orderedOptions.length) % orderedOptions.length);
        break;
      case 'Home':
        e.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        e.preventDefault();
        setActiveIndex(orderedOptions.length - 1);
        break;
      case 'Enter':
      case ' ': {
        e.preventDefault();
        const chosen = orderedOptions[activeIndex];
        if (chosen) selectOption(chosen);
        break;
      }
      case 'Escape':
        e.preventDefault();
        closeMenu();
        triggerRef.current?.focus();
        break;
      case 'Tab':
        closeMenu();
        break;
      default:
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const ch = e.key.toLowerCase();
          const start = (activeIndex + 1) % orderedOptions.length;
          for (let offset = 0; offset < orderedOptions.length; offset += 1) {
            const idx = (start + offset) % orderedOptions.length;
            if (orderedOptions[idx].label.toLowerCase().startsWith(ch)) {
              setActiveIndex(idx);
              break;
            }
          }
        }
        break;
    }
  };

  const triggerColors = selectedOption?.team ? resolveTeamColors(selectedOption.team) : null;
  const triggerStyle: React.CSSProperties = {
    maxWidth: maxTriggerWidth,
    ...(selectedOption?.isOwn && triggerColors
      ? ({
          '--own-primary': triggerColors.primary,
          '--own-secondary': triggerColors.secondary,
        } as React.CSSProperties)
      : triggerColors
        ? {
            borderColor: `color-mix(in srgb, ${triggerColors.primary} 48%, var(--border-subtle))`,
          }
        : {}),
  };

  const hasPinnedOwn = orderedOptions.some((o) => o.isOwn);
  const hasOtherAfterOwn = hasPinnedOwn && orderedOptions.some((o) => !o.isAll && !o.isOwn);

  return (
    <div className="team-picker-wrap">
      {triggerVariant === 'icon' ? (
        <button
          ref={triggerRef}
          id={id}
          type="button"
          className="bp-icon-trigger"
          disabled={!canOpenPopover}
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-label={ariaLabel}
          title={selectedOption ? `${selectedOption.label} — Tap for details` : ariaLabel}
          onClick={() => (isOpen ? closeMenu() : openMenu())}
          onKeyDown={handleKeyDown}
        >
          {selectedOption?.team ? (
            <TeamIcon team={selectedOption.team} size={iconTriggerSize} />
          ) : (
            <span
              style={{
                width: `${iconTriggerSize}px`,
                height: `${iconTriggerSize}px`,
                borderRadius: '10px',
                background: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Users size={18} />
            </span>
          )}
          <span className="bp-icon-caret" aria-hidden="true">
            <ChevronDown
              size={10}
              style={{
                transform: isOpen ? 'rotate(180deg)' : undefined,
                transition: 'transform 0.14s ease',
              }}
            />
          </span>
          {iconBadgeCount > 0 && (
            <span
              className="bp-icon-alert-dot"
              aria-label={`${iconBadgeCount} needs action`}
            >
              {iconBadgeCount}
            </span>
          )}
        </button>
      ) : (
        <button
          ref={triggerRef}
          id={id}
          type="button"
          className={`team-picker-trigger${triggerVariant === 'frosted' ? ' team-picker-trigger--frosted' : ''}${selectedOption?.isOwn ? ' is-own' : ''}`}
          style={triggerStyle}
          disabled={!canOpenPopover}
          aria-haspopup={popoverHeader ? undefined : 'listbox'}
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-label={ariaLabel}
          onClick={() => (isOpen ? closeMenu() : openMenu())}
          onKeyDown={handleKeyDown}
        >
          <span className="team-picker-trigger-main">
            {selectedOption?.team ? (
              <TeamIcon team={selectedOption.team} size={18} />
            ) : selectedOption?.isAll ? (
              <span className="team-picker-all-dot" aria-hidden="true" />
            ) : null}
            <span className="team-picker-trigger-label">
              {selectedOption ? selectedOption.label : emptyLabel}
            </span>
          </span>
          <ChevronDown
            size={14}
            style={{
              flexShrink: 0,
              color: 'var(--text-muted)',
              transform: isOpen ? 'rotate(180deg)' : undefined,
              transition: 'transform 0.14s ease',
            }}
          />
        </button>
      )}

      <div
        ref={popoverRef}
        id={listboxId}
        {...({ popover: 'auto' } as React.HTMLAttributes<HTMLDivElement>)}
        role={popoverHeader ? undefined : 'listbox'}
        aria-label={ariaLabel}
        className={`team-picker-popover${useFallbackFixed && isOpen ? ' is-fallback-open' : ''}`}
        onKeyDown={handleKeyDown}
      >
        {popoverHeader && (
          <div className="team-picker-header-section">{popoverHeader}</div>
        )}

        {canSwitchTeam && orderedOptions.length > 0 && (
          <>
            {popoverHeader && (
              <div className="team-picker-section-label">Switch Team</div>
            )}
            {orderedOptions.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isActive = idx === activeIndex;
              const tc = opt.team ? resolveTeamColors(opt.team) : null;
              return (
                <React.Fragment key={opt.value}>
                  <button
                    type="button"
                    role={popoverHeader ? undefined : 'option'}
                    data-opt-idx={idx}
                    aria-selected={popoverHeader ? undefined : isSelected}
                    tabIndex={popoverHeader ? 0 : -1}
                    className={`team-picker-option${opt.isOwn ? ' is-own-option' : ''}${isActive ? ' is-active' : ''}${isSelected ? ' is-selected' : ''}`}
                    style={
                      tc
                        ? ({
                            '--own-primary': tc.primary,
                            '--own-secondary': tc.secondary,
                          } as React.CSSProperties)
                        : undefined
                    }
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectOption(opt)}
                  >
                    {tc && (
                      <span
                        aria-hidden="true"
                        className="team-picker-option-stripe"
                        style={{ background: buildTeamVerticalBarGradient(tc) }}
                      />
                    )}
                    <span className="team-picker-option-main">
                      {opt.team ? (
                        <TeamIcon team={opt.team} size={18} />
                      ) : (
                        <span className="team-picker-all-dot" aria-hidden="true" />
                      )}
                      <span className="team-picker-option-label">{opt.label}</span>
                    </span>
                    <span className="team-picker-option-end">
                      {opt.meta && <span className="team-picker-option-meta">{opt.meta}</span>}
                      {isSelected && <Check size={14} color="var(--accent-primary)" />}
                    </span>
                  </button>
                  {opt.isOwn && hasOtherAfterOwn && <div className="team-picker-divider" />}
                </React.Fragment>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
};
