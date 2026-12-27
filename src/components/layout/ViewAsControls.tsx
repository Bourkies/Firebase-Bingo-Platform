import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Eye, Lock, ShieldAlert, X } from 'lucide-react';
import {
  VIEW_AS_COMPACT_EVENT_STATE_OPTIONS,
  VIEW_AS_EVENT_STATE_OPTIONS,
  VIEW_AS_ROLE_OPTIONS,
  normalizeViewAsSelection,
  type ViewAsEventState,
  type ViewAsRole,
  type ViewAsSelection,
} from '@/domain/viewAs';
import { useViewAsSession } from '@/hooks/useViewAsSession';
import { isEventRoute } from '@/types/ui';
import type { TeamDefinition } from '@/types';
import {
  computeClampedPopoverPosition,
  type ClampedPopoverCoords,
} from '@/utils/mobileNavbar';

export interface PreviewReadOnlyBannerProps {
  message: React.ReactNode;
  icon?: 'alert' | 'shield';
  marginBottom?: string;
}

export const PreviewReadOnlyBanner: React.FC<PreviewReadOnlyBannerProps> = ({
  message,
  icon = 'alert',
  marginBottom = '1rem',
}) => {
  return (
    <div
      style={{
        marginBottom,
        padding: '0.7rem 1rem',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'rgba(245, 158, 11, 0.14)',
        border: '1px solid rgba(245, 158, 11, 0.45)',
        color: '#fbbf24',
        fontSize: '0.86rem',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
      }}
    >
      {icon === 'shield' ? <ShieldAlert size={16} /> : <AlertTriangle size={16} />}
      <span>{message}</span>
    </div>
  );
};

interface ViewAsSelectionFieldsProps {
  layout: 'stacked' | 'inline';
  idPrefix: string;
  selection: ViewAsSelection;
  teamList: TeamDefinition[];
  compactStateLabels?: boolean;
  onRoleChange: (role: ViewAsRole) => void;
  onTeamChange: (teamId: string | null) => void;
  onEventStateChange: (eventState: ViewAsEventState) => void;
}

const ViewAsSelectionFields: React.FC<ViewAsSelectionFieldsProps> = ({
  layout,
  idPrefix,
  selection,
  teamList,
  compactStateLabels = false,
  onRoleChange,
  onTeamChange,
  onEventStateChange,
}) => {
  const stateOptions = compactStateLabels
    ? VIEW_AS_COMPACT_EVENT_STATE_OPTIONS
    : VIEW_AS_EVENT_STATE_OPTIONS;

  const roleId = `${idPrefix}-role`;
  const teamId = `${idPrefix}-team`;
  const stateId = `${idPrefix}-state`;

  if (layout === 'inline') {
    const inlineLabelStyle: React.CSSProperties = {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '0.35rem',
      fontSize: '0.76rem',
      color: 'var(--text-primary)',
      fontWeight: 600,
    };
    const inlineSelectStyle: React.CSSProperties = {
      width: 'auto',
      maxWidth: '200px',
      padding: '0.26rem 0.48rem',
      fontSize: '0.78rem',
    };

    return (
      <>
        <label htmlFor={roleId} style={inlineLabelStyle}>
          <span>Role</span>
          <select
            id={roleId}
            aria-label="View As Role"
            className="input"
            style={{ ...inlineSelectStyle, minWidth: '140px' }}
            value={selection.role}
            onChange={(e) => onRoleChange(e.target.value as ViewAsRole)}
          >
            {VIEW_AS_ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label htmlFor={teamId} style={inlineLabelStyle}>
          <span>Team</span>
          <select
            id={teamId}
            aria-label="View As Team"
            className="input"
            style={{ ...inlineSelectStyle, minWidth: '130px' }}
            disabled={selection.role === 'spectator'}
            value={selection.role === 'spectator' ? '' : (selection.teamId ?? '')}
            onChange={(e) => onTeamChange(e.target.value || null)}
          >
            <option value="">No Team</option>
            {teamList.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <label htmlFor={stateId} style={inlineLabelStyle}>
          <span>State</span>
          <select
            id={stateId}
            aria-label="View As Event State"
            className="input"
            style={{ ...inlineSelectStyle, minWidth: '140px' }}
            value={selection.eventState}
            onChange={(e) => onEventStateChange(e.target.value as ViewAsEventState)}
          >
            {stateOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </>
    );
  }

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '0.74rem',
    color: 'var(--text-secondary)',
    marginBottom: '3px',
  };
  const selectStyle: React.CSSProperties = {
    fontSize: '0.8rem',
    padding: '0.35rem 0.5rem',
  };

  return (
    <>
      <div>
        <label htmlFor={roleId} style={labelStyle}>
          Role
        </label>
        <select
          id={roleId}
          aria-label="View As Role"
          className="input"
          style={selectStyle}
          value={selection.role}
          onChange={(e) => onRoleChange(e.target.value as ViewAsRole)}
        >
          {VIEW_AS_ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={teamId} style={labelStyle}>
          Team
        </label>
        <select
          id={teamId}
          aria-label="View As Team"
          className="input"
          style={selectStyle}
          disabled={selection.role === 'spectator'}
          value={selection.role === 'spectator' ? '' : (selection.teamId ?? '')}
          onChange={(e) => onTeamChange(e.target.value || null)}
        >
          <option value="">No Team</option>
          {teamList.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        {selection.role === 'captain' && teamList.length === 0 && (
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            No teams exist yet — simulating Captain without a team.
          </div>
        )}
      </div>

      <div>
        <label htmlFor={stateId} style={labelStyle}>
          Event State
        </label>
        <select
          id={stateId}
          aria-label="View As Event State"
          className="input"
          style={selectStyle}
          value={selection.eventState}
          onChange={(e) => onEventStateChange(e.target.value as ViewAsEventState)}
        >
          {stateOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
};

function useViewAsDraft(isOpen: boolean) {
  const session = useViewAsSession();
  const [draft, setDraft] = useState<ViewAsSelection>(() => session.getDefaultSelection());

  useEffect(() => {
    if (!isOpen) return;
    setDraft((prev) => ({
      ...session.getDefaultSelection({
        role: prev.role,
        preferredTeamId: prev.teamId,
      }),
      eventState: prev.eventState,
    }));
  }, [isOpen, session.getDefaultSelection]);

  const setRole = (role: ViewAsRole) => {
    setDraft((prev) =>
      normalizeViewAsSelection({ ...prev, role }, session.teamIds)
    );
  };

  const setTeamId = (teamId: string | null) => {
    setDraft((prev) =>
      normalizeViewAsSelection({ ...prev, teamId }, session.teamIds)
    );
  };

  const setEventState = (eventState: ViewAsEventState) => {
    setDraft((prev) => ({ ...prev, eventState }));
  };

  return { session, draft, setRole, setTeamId, setEventState };
}

export const ViewAsNavButton: React.FC = () => {
  const fieldIdPrefix = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<ClampedPopoverCoords | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const { session, draft, setRole, setTeamId, setEventState } = useViewAsDraft(isOpen);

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

  if (!session.canUse) return null;

  const handleExit = () => {
    setIsOpen(false);
    session.exit();
  };

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    session.start(draft);
    setIsOpen(false);
  };

  if (session.isActive) {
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

          <ViewAsSelectionFields
            layout="stacked"
            idPrefix={fieldIdPrefix}
            selection={draft}
            teamList={session.teamList}
            onRoleChange={setRole}
            onTeamChange={setTeamId}
            onEventStateChange={setEventState}
          />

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
  const fieldIdPrefix = useId();
  const [isExpanded, setIsExpanded] = useState(false);

  const { session, draft, setRole, setTeamId, setEventState } = useViewAsDraft(isExpanded);

  if (!session.canUse) return null;

  const handleExit = () => {
    setIsExpanded(false);
    session.exit();
    onComplete?.();
  };

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    session.start(draft);
    setIsExpanded(false);
    onComplete?.();
  };

  if (session.isActive) {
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
          <ViewAsSelectionFields
            layout="stacked"
            idPrefix={fieldIdPrefix}
            selection={draft}
            teamList={session.teamList}
            onRoleChange={setRole}
            onTeamChange={setTeamId}
            onEventStateChange={setEventState}
          />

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
  const fieldIdPrefix = useId();
  const session = useViewAsSession();
  const { viewAs } = session;

  if (!isEventRoute(session.currentRoute) || !session.isActive || !viewAs) {
    return null;
  }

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
        <ViewAsSelectionFields
          layout="inline"
          idPrefix={fieldIdPrefix}
          selection={viewAs}
          teamList={session.teamList}
          compactStateLabels
          onRoleChange={(role) => session.update({ role })}
          onTeamChange={(teamId) => session.update({ teamId })}
          onEventStateChange={(eventState) => session.update({ eventState })}
        />

        <button
          type="button"
          className="btn"
          onClick={session.exit}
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
