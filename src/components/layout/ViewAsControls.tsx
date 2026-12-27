import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Lock, X } from 'lucide-react';
import {
  normalizeViewAsSelection,
  type ViewAsEventState,
  type ViewAsRole,
} from '@/domain/accessPolicy';
import { useEventAccessPolicy } from '@/hooks/useEventAccessPolicy';
import { useEventStore } from '@/stores/eventStore';
import { useTeamStore } from '@/stores/teamStore';
import { useUIStore } from '@/stores/uiStore';
import { navigate } from '@/stores/navigation';
import { isEventRoute } from '@/types/ui';
import {
  computeClampedPopoverPosition,
  type ClampedPopoverCoords,
} from '@/utils/mobileNavbar';

const ROLE_OPTIONS: Array<{ value: ViewAsRole; label: string }> = [
  { value: 'spectator', label: 'Spectator (Logged Out)' },
  { value: 'player', label: 'Player' },
  { value: 'captain', label: 'Captain' },
  { value: 'event_mod', label: 'Event Mod' },
];

const EVENT_STATE_OPTIONS: Array<{ value: ViewAsEventState; label: string }> = [
  { value: 'current', label: 'Current Event Settings' },
  { value: 'simulate_live', label: 'Simulate Live (Active & Uncensored)' },
  { value: 'simulate_censored', label: 'Simulate Censored (Active & Censored)' },
];

const BANNER_EVENT_STATE_OPTIONS: Array<{ value: ViewAsEventState; label: string }> = [
  { value: 'current', label: 'Current Settings' },
  { value: 'simulate_live', label: 'Simulate Live' },
  { value: 'simulate_censored', label: 'Simulate Censored' },
];

export const ViewAsNavButton: React.FC = () => {
  const policy = useEventAccessPolicy();
  const currentRoute = useUIStore((s) => s.currentRoute);
  const viewAs = useUIStore((s) => s.viewAs);
  const startViewAs = useUIStore((s) => s.startViewAs);
  const clearViewAs = useUIStore((s) => s.clearViewAs);

  const eventId = useEventStore((s) => s.eventId);
  const events = useEventStore((s) => s.events);
  const config = useEventStore((s) => s.config);
  const teams = useTeamStore((s) => s.teams);

  const [isOpen, setIsOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<ClampedPopoverCoords | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const teamList = useMemo(() => Object.values(teams), [teams]);
  const teamIds = useMemo(() => teamList.map((t) => t.id), [teamList]);
  const eventMeta = events.find((ev) => ev.id === eventId) ?? null;

  const defaultEventState: ViewAsEventState =
    eventMeta?.status === 'draft' || config.setupModeEnabled
      ? 'simulate_live'
      : 'current';

  const [draftRole, setDraftRole] = useState<ViewAsRole>('player');
  const [draftTeamId, setDraftTeamId] = useState<string | null>(null);
  const [draftEventState, setDraftEventState] = useState<ViewAsEventState>(defaultEventState);

  useEffect(() => {
    if (!isOpen) return;
    setDraftEventState(
      eventMeta?.status === 'draft' || config.setupModeEnabled
        ? 'simulate_live'
        : 'current'
    );
    setDraftTeamId((prev) => {
      if (prev && teamIds.includes(prev)) return prev;
      return teamIds[0] ?? null;
    });
  }, [isOpen, eventMeta?.status, config.setupModeEnabled, teamIds]);

  useEffect(() => {
    if (!isOpen) {
      setPopoverCoords(null);
      return;
    }
    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn || typeof window === 'undefined') return;
      setPopoverCoords(
        computeClampedPopoverPosition({
          anchorRect: btn.getBoundingClientRect(),
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          preferredWidth: 300,
        })
      );
    };
    updatePosition();
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition);
    };
  }, [isOpen]);

  if (!policy.preview.canUse) return null;

  const handleExit = () => {
    const returnRoute = viewAs?.returnRoute ?? null;
    clearViewAs();
    setIsOpen(false);
    if (returnRoute && returnRoute !== currentRoute) {
      navigate(returnRoute);
    }
  };

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeViewAsSelection(
      {
        role: draftRole,
        teamId: draftTeamId,
        eventState: draftEventState,
      },
      teamIds
    );
    startViewAs({
      eventId,
      returnRoute: currentRoute,
      ...normalized,
    });
    setIsOpen(false);
  };

  const handleRoleChange = (nextRole: ViewAsRole) => {
    const normalized = normalizeViewAsSelection(
      {
        role: nextRole,
        teamId: draftTeamId,
        eventState: draftEventState,
      },
      teamIds
    );
    setDraftRole(normalized.role);
    setDraftTeamId(normalized.teamId);
  };

  if (policy.preview.isActive) {
    return (
      <button
        type="button"
        onClick={handleExit}
        className="btn btn-secondary"
        style={{
          fontSize: '0.75rem',
          padding: '0.35rem 0.65rem',
          borderColor: '#f59e0b',
          backgroundColor: 'rgba(245, 158, 11, 0.16)',
          color: '#fbbf24',
          fontWeight: 700,
        }}
        title="Exit View As Preview Mode"
      >
        <Eye size={14} />
        <span>Previewing</span>
      </button>
    );
  }

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="btn btn-secondary"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        style={{
          fontSize: '0.75rem',
          padding: '0.35rem 0.65rem',
          borderColor: isOpen ? 'var(--accent-primary)' : 'var(--border-subtle)',
        }}
        title="Preview this event as another role, team, or launch state (read-only)"
      >
        <Eye size={14} />
        <span>View As</span>
      </button>

      {isOpen && popoverCoords && (
        <form
          onSubmit={handleStart}
          role="dialog"
          aria-label="View As Preview Options"
          className="glass-panel"
          style={{
            position: 'fixed',
            top: `${popoverCoords.top}px`,
            left: `${popoverCoords.left}px`,
            width: `${popoverCoords.width}px`,
            maxHeight: `${popoverCoords.maxHeight}px`,
            overflowY: 'auto',
            padding: '0.85rem',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-lg)',
            border: '1px solid var(--border-strong)',
            zIndex: 1100,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.7rem',
          }}
        >
          <div>
            <div style={{ fontSize: '0.86rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Eye size={15} color="#f59e0b" />
              <span>View As Preview</span>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Read-only client preview. Never saved to Firestore.
            </div>
          </div>

          <div>
            <label
              htmlFor="view-as-popover-role"
              style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '3px' }}
            >
              Role
            </label>
            <select
              id="view-as-popover-role"
              className="input"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
              value={draftRole}
              onChange={(e) => handleRoleChange(e.target.value as ViewAsRole)}
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="view-as-popover-team"
              style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '3px' }}
            >
              Team
            </label>
            <select
              id="view-as-popover-team"
              className="input"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
              disabled={draftRole === 'spectator'}
              value={draftRole === 'spectator' ? '' : (draftTeamId ?? '')}
              onChange={(e) => setDraftTeamId(e.target.value || null)}
            >
              <option value="">No Team</option>
              {teamList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {draftRole === 'captain' && teamList.length === 0 && (
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                No teams exist yet — simulating Captain without a team.
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="view-as-popover-state"
              style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '3px' }}
            >
              Event State
            </label>
            <select
              id="view-as-popover-state"
              className="input"
              style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
              value={draftEventState}
              onChange={(e) => setDraftEventState(e.target.value as ViewAsEventState)}
            >
              {EVENT_STATE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '2px' }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.65rem' }}
              onClick={() => setIsOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
            >
              <Eye size={13} />
              <span>Start Preview</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export const ViewAsDrawerControl: React.FC<{ onComplete?: () => void }> = ({ onComplete }) => {
  const policy = useEventAccessPolicy();
  const currentRoute = useUIStore((s) => s.currentRoute);
  const viewAs = useUIStore((s) => s.viewAs);
  const startViewAs = useUIStore((s) => s.startViewAs);
  const clearViewAs = useUIStore((s) => s.clearViewAs);

  const eventId = useEventStore((s) => s.eventId);
  const events = useEventStore((s) => s.events);
  const config = useEventStore((s) => s.config);
  const teams = useTeamStore((s) => s.teams);

  const [isExpanded, setIsExpanded] = useState(false);

  const teamList = useMemo(() => Object.values(teams), [teams]);
  const teamIds = useMemo(() => teamList.map((t) => t.id), [teamList]);
  const eventMeta = events.find((ev) => ev.id === eventId) ?? null;

  const defaultEventState: ViewAsEventState =
    eventMeta?.status === 'draft' || config.setupModeEnabled
      ? 'simulate_live'
      : 'current';

  const [draftRole, setDraftRole] = useState<ViewAsRole>('player');
  const [draftTeamId, setDraftTeamId] = useState<string | null>(null);
  const [draftEventState, setDraftEventState] = useState<ViewAsEventState>(defaultEventState);

  useEffect(() => {
    if (!isExpanded) return;
    setDraftEventState(
      eventMeta?.status === 'draft' || config.setupModeEnabled
        ? 'simulate_live'
        : 'current'
    );
    setDraftTeamId((prev) => {
      if (prev && teamIds.includes(prev)) return prev;
      return teamIds[0] ?? null;
    });
  }, [isExpanded, eventMeta?.status, config.setupModeEnabled, teamIds]);

  if (!policy.preview.canUse) return null;

  const handleExit = () => {
    const returnRoute = viewAs?.returnRoute ?? null;
    clearViewAs();
    setIsExpanded(false);
    if (returnRoute && returnRoute !== currentRoute) {
      navigate(returnRoute);
    }
    onComplete?.();
  };

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeViewAsSelection(
      {
        role: draftRole,
        teamId: draftTeamId,
        eventState: draftEventState,
      },
      teamIds
    );
    startViewAs({
      eventId,
      returnRoute: currentRoute,
      ...normalized,
    });
    setIsExpanded(false);
    onComplete?.();
  };

  const handleRoleChange = (nextRole: ViewAsRole) => {
    const normalized = normalizeViewAsSelection(
      {
        role: nextRole,
        teamId: draftTeamId,
        eventState: draftEventState,
      },
      teamIds
    );
    setDraftRole(normalized.role);
    setDraftTeamId(normalized.teamId);
  };

  if (policy.preview.isActive) {
    return (
      <button
        type="button"
        onClick={handleExit}
        className="btn btn-secondary"
        style={{
          width: '100%',
          justifyContent: 'center',
          fontSize: '0.78rem',
          padding: '0.45rem 0.65rem',
          borderColor: '#f59e0b',
          backgroundColor: 'rgba(245, 158, 11, 0.16)',
          color: '#fbbf24',
          fontWeight: 700,
        }}
      >
        <Eye size={14} />
        <span>Exit View As Preview</span>
      </button>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="btn btn-secondary"
        aria-expanded={isExpanded}
        style={{
          width: '100%',
          justifyContent: 'center',
          fontSize: '0.78rem',
          padding: '0.45rem 0.65rem',
          borderColor: isExpanded ? 'var(--accent-primary)' : 'var(--border-subtle)',
        }}
      >
        <Eye size={14} />
        <span>View As</span>
      </button>

      {isExpanded && (
        <form
          onSubmit={handleStart}
          style={{
            padding: '0.7rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <select
            aria-label="View As Role"
            className="input"
            style={{ fontSize: '0.78rem', padding: '0.32rem 0.45rem' }}
            value={draftRole}
            onChange={(e) => handleRoleChange(e.target.value as ViewAsRole)}
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="View As Team"
            className="input"
            style={{ fontSize: '0.78rem', padding: '0.32rem 0.45rem' }}
            disabled={draftRole === 'spectator'}
            value={draftRole === 'spectator' ? '' : (draftTeamId ?? '')}
            onChange={(e) => setDraftTeamId(e.target.value || null)}
          >
            <option value="">No Team</option>
            {teamList.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            aria-label="View As Event State"
            className="input"
            style={{ fontSize: '0.78rem', padding: '0.32rem 0.45rem' }}
            value={draftEventState}
            onChange={(e) => setDraftEventState(e.target.value as ViewAsEventState)}
          >
            {EVENT_STATE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center', fontSize: '0.78rem', padding: '0.38rem 0.65rem' }}
          >
            <Eye size={13} />
            <span>Start Preview</span>
          </button>
        </form>
      )}
    </div>
  );
};

export const ViewAsBanner: React.FC = () => {
  const currentRoute = useUIStore((s) => s.currentRoute);
  const viewAs = useUIStore((s) => s.viewAs);
  const updateViewAs = useUIStore((s) => s.updateViewAs);
  const clearViewAs = useUIStore((s) => s.clearViewAs);

  const policy = useEventAccessPolicy();
  const teams = useTeamStore((s) => s.teams);

  const teamList = useMemo(() => Object.values(teams), [teams]);
  const teamIds = useMemo(() => teamList.map((t) => t.id), [teamList]);

  if (!isEventRoute(currentRoute) || !policy.preview.isActive || !viewAs) {
    return null;
  }

  const handleRoleChange = (nextRole: ViewAsRole) => {
    const normalized = normalizeViewAsSelection(
      {
        role: nextRole,
        teamId: viewAs.teamId,
        eventState: viewAs.eventState,
      },
      teamIds
    );
    updateViewAs(normalized);
  };

  const handleTeamChange = (nextTeamId: string | null) => {
    const normalized = normalizeViewAsSelection(
      {
        role: viewAs.role,
        teamId: nextTeamId,
        eventState: viewAs.eventState,
      },
      teamIds
    );
    updateViewAs(normalized);
  };

  const handleExit = () => {
    const returnRoute = viewAs.returnRoute;
    clearViewAs();
    if (returnRoute && returnRoute !== currentRoute) {
      navigate(returnRoute);
    }
  };

  return (
    <div
      role="region"
      aria-label="View As Preview Mode Controls"
      className="view-as-banner"
      style={{
        width: '100%',
        padding: '0.6rem 1.25rem',
        background:
          'linear-gradient(90deg, rgba(217, 119, 6, 0.24) 0%, rgba(79, 70, 229, 0.24) 100%)',
        backgroundColor: 'var(--bg-surface-elevated)',
        borderBottom: '2px solid #f59e0b',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.28)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.6rem 1rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '0.2rem 0.6rem',
            borderRadius: '9999px',
            backgroundColor: '#f59e0b',
            color: '#111827',
            fontSize: '0.72rem',
            fontWeight: 800,
            letterSpacing: '0.04em',
            whiteSpace: 'nowrap',
          }}
        >
          <Eye size={13} />
          <span>VIEW AS PREVIEW</span>
        </span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '0.18rem 0.5rem',
            borderRadius: '9999px',
            border: '1px solid rgba(251, 191, 36, 0.45)',
            backgroundColor: 'rgba(17, 24, 39, 0.35)',
            color: '#fde68a',
            fontSize: '0.7rem',
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}
        >
          <Lock size={11} />
          <span>Read-Only Preview</span>
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem',
          maxWidth: '100%',
        }}
      >
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', color: 'var(--text-primary)', fontWeight: 600 }}>
          <span>Role</span>
          <select
            aria-label="View As Role"
            className="input"
            style={{
              width: 'auto',
              minWidth: '140px',
              maxWidth: '200px',
              padding: '0.26rem 0.48rem',
              fontSize: '0.78rem',
            }}
            value={viewAs.role}
            onChange={(e) => handleRoleChange(e.target.value as ViewAsRole)}
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', color: 'var(--text-primary)', fontWeight: 600 }}>
          <span>Team</span>
          <select
            aria-label="View As Team"
            className="input"
            style={{
              width: 'auto',
              minWidth: '130px',
              maxWidth: '200px',
              padding: '0.26rem 0.48rem',
              fontSize: '0.78rem',
            }}
            disabled={viewAs.role === 'spectator'}
            value={viewAs.role === 'spectator' ? '' : (viewAs.teamId ?? '')}
            onChange={(e) => handleTeamChange(e.target.value || null)}
          >
            <option value="">No Team</option>
            {teamList.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', color: 'var(--text-primary)', fontWeight: 600 }}>
          <span>State</span>
          <select
            aria-label="View As Event State"
            className="input"
            style={{
              width: 'auto',
              minWidth: '140px',
              maxWidth: '200px',
              padding: '0.26rem 0.48rem',
              fontSize: '0.78rem',
            }}
            value={viewAs.eventState}
            onChange={(e) =>
              updateViewAs({ eventState: e.target.value as ViewAsEventState })
            }
          >
            {BANNER_EVENT_STATE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="btn"
          onClick={handleExit}
          style={{
            padding: '0.3rem 0.7rem',
            fontSize: '0.78rem',
            fontWeight: 700,
            backgroundColor: '#f59e0b',
            color: '#111827',
            border: '1px solid #d97706',
          }}
        >
          <X size={14} />
          <span>Exit Preview</span>
        </button>
      </div>
    </div>
  );
};
