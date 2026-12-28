import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Eye,
  EyeOff,
  Gauge,
  Lock,
  LogOut,
  Presentation,
  RefreshCw,
  Shield,
  Terminal,
  User,
} from 'lucide-react';
import type { EventMeta } from '@/types';
import type { AppRoute } from '@/types/ui';

export interface NavItemConfig {
  id: AppRoute;
  label: string;
  icon: React.ReactNode;
  visible: boolean;
}

export const NavbarBrand: React.FC<{
  variant: 'desktop' | 'mobile';
  title: string;
  subtitle?: string;
  onClick: () => void;
}> = ({ variant, title, subtitle, onClick }) => {
  if (variant === 'mobile') {
    return (
      <div
        onClick={onClick}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.55rem',
          cursor: 'pointer',
          minWidth: 0,
          flex: '1 1 auto',
        }}
      >
        <div
          style={{
            width: '30px',
            height: '30px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--accent-gradient)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: 'var(--shadow-glow)',
            color: '#fff',
            fontWeight: 800,
            fontSize: '0.95rem',
            flexShrink: 0,
          }}
        >
          ⚔️
        </div>
        <span
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '0.94rem',
            fontWeight: 700,
            letterSpacing: '0.03em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {title}
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
        cursor: 'pointer',
        minWidth: 0,
      }}
      onClick={onClick}
    >
      <div
        style={{
          width: '28px',
          height: '28px',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--accent-gradient)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: 'var(--shadow-glow)',
          color: '#fff',
          fontWeight: 800,
          fontSize: '0.9rem',
          flexShrink: 0,
        }}
      >
        ⚔️
      </div>
      <div style={{ minWidth: 0 }}>
        <h1
          style={{
            fontSize: '0.88rem',
            fontWeight: 700,
            margin: 0,
            letterSpacing: '0.03em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '280px',
            lineHeight: 1.15,
          }}
        >
          {title}
        </h1>
        <div
          style={{
            fontSize: '0.68rem',
            color: 'var(--text-muted)',
            lineHeight: 1.05,
            whiteSpace: 'nowrap',
          }}
        >
          {subtitle}
        </div>
      </div>
    </div>
  );
};

export const EventSwitcherSelect: React.FC<{
  variant: 'desktop' | 'mobile';
  eventId: string;
  currentEventTitle: string;
  visibleEvents: EventMeta[];
  onSelectEvent: (nextEventId: string) => void;
}> = ({ variant, eventId, currentEventTitle, visibleEvents, onSelectEvent }) => {
  if (visibleEvents.length === 0) return null;

  const missingCurrentOption = !visibleEvents.some((ev) => ev.id === eventId) ? (
    <option value={eventId}>{currentEventTitle || eventId}</option>
  ) : null;

  const options = visibleEvents.map((ev) => (
    <option key={ev.id} value={ev.id}>
      {ev.title} ({ev.status})
    </option>
  ));

  if (variant === 'mobile') {
    return (
      <div className="mobile-nav-drawer-section mobile-nav-drawer-divider">
        <label
          htmlFor="mobile-event-switcher"
          className="mobile-nav-drawer-label"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
        >
          <Calendar size={12} />
          <span>Switch Event</span>
        </label>
        <select
          id="mobile-event-switcher"
          className="input"
          value={eventId}
          onChange={(e) => onSelectEvent(e.target.value)}
          style={{ fontSize: '0.84rem', padding: '0.45rem 0.6rem' }}
        >
          {missingCurrentOption}
          {options}
        </select>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 1, minWidth: 0 }}>
      <Calendar size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
      <select
        aria-label="Switch Event"
        className="input"
        value={eventId}
        onChange={(e) => onSelectEvent(e.target.value)}
        style={{
          width: 'auto',
          minWidth: '110px',
          maxWidth: '195px',
          padding: '0 0.45rem',
        }}
      >
        {missingCurrentOption}
        {options}
      </select>
    </div>
  );
};

export const GodViewToggleButton: React.FC<{
  variant: 'desktop' | 'mobile';
  canToggle: boolean;
  isActive: boolean;
  isLockedByPrivatePolicy: boolean;
  lockedReason: string | null;
  onToggle: () => void;
}> = ({ variant, canToggle, isActive, isLockedByPrivatePolicy, lockedReason, onToggle }) => {
  const isMobile = variant === 'mobile';
  const iconSize = isMobile ? 14 : 13;

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!canToggle}
      className="btn btn-secondary"
      style={
        isMobile
          ? {
              width: '100%',
              justifyContent: 'center',
              fontSize: '0.78rem',
              padding: '0.45rem 0.65rem',
              borderColor: isActive ? 'var(--accent-primary)' : 'var(--border-subtle)',
              backgroundColor: isActive ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
            }
          : {
              padding: '0 0.6rem',
              borderColor: isActive ? 'var(--accent-primary)' : 'var(--border-subtle)',
              backgroundColor: isActive ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
              opacity: canToggle ? 1 : 0.7,
            }
      }
      title={
        isMobile
          ? undefined
          : lockedReason ||
            (isActive
              ? 'God View Active (All tiles & teams visible)'
              : 'Playing Competitor View Active (Fair-play visibility)')
      }
    >
      {isLockedByPrivatePolicy ? (
        <>
          <Lock size={iconSize} />
          <span>Fair Play (Locked)</span>
        </>
      ) : isActive ? (
        <>
          <Eye size={iconSize} color="var(--accent-primary)" />
          <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>God View</span>
        </>
      ) : (
        <>
          <EyeOff size={iconSize} />
          <span>Fair Play</span>
        </>
      )}
    </button>
  );
};

export const ProfileAvatar: React.FC<{
  variant: 'desktop' | 'mobile';
  avatarUrl: string | null;
  displayName: string;
}> = ({ variant, avatarUrl, displayName }) => {
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Reset error flag whenever the active avatar URL changes (e.g. switching events or accounts).
  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarUrl]);

  if (variant === 'mobile') {
    return avatarUrl && !avatarFailed ? (
      <img
        src={avatarUrl}
        alt={displayName}
        onError={() => setAvatarFailed(true)}
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      />
    ) : (
      <User size={16} color="var(--text-primary)" />
    );
  }

  return avatarUrl && !avatarFailed ? (
    <img
      src={avatarUrl}
      alt={displayName}
      onError={() => setAvatarFailed(true)}
      style={{
        width: '20px',
        height: '20px',
        borderRadius: '50%',
        objectFit: 'cover',
        flexShrink: 0,
      }}
    />
  ) : (
    <div
      style={{
        width: '20px',
        height: '20px',
        borderRadius: '50%',
        backgroundColor: 'var(--accent-primary)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#fff',
        fontSize: '0.7rem',
        flexShrink: 0,
      }}
    >
      <User size={12} />
    </div>
  );
};

export const ConnectionStatusPill: React.FC<{
  isOnline: boolean;
  isDbConnected: boolean;
}> = ({ isOnline, isDbConnected }) => {
  const connected = isOnline && isDbConnected;
  return (
    <div
      className="navbar-conn-pill nav-tip"
      data-tip={connected ? 'Live · Realtime sync connected' : 'Offline · Viewing cached data'}
      tabIndex={0}
      aria-label={connected ? 'Firebase Realtime Connected' : 'Offline / Database Disconnected'}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        padding: '0.3rem 0.6rem',
        borderRadius: 'var(--radius-sm)',
        fontSize: '0.75rem',
        fontWeight: 500,
        backgroundColor: connected ? 'var(--status-verified-bg)' : 'var(--status-rejected-bg)',
        border: `1px solid ${
          connected ? 'var(--status-verified-border)' : 'var(--status-rejected-border)'
        }`,
        color: connected ? 'var(--status-verified-text)' : 'var(--status-rejected-text)',
      }}
    >
      <div
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          backgroundColor: connected ? 'var(--status-verified-border)' : 'var(--status-rejected-border)',
        }}
      />
      <span>{connected ? 'Live' : 'Offline'}</span>
    </div>
  );
};

export const ProfileMenuPopover: React.FC<{
  id: string;
  activeDisplayName: string;
  roleBadgeLabel: string;
  discordId: string;
  inEventView: boolean;
  canAccessSiteAdmin: boolean;
  isSiteAdmin: boolean;
  preferLowResBoardImages: boolean;
  debugConsoleLogs: boolean;
  isOffline: boolean;
  isRefreshingProfile: boolean;
  onNavigateSiteAdmin: () => void;
  onToggleLowResBoards: () => void;
  onToggleDebugConsoleLogs: () => void;
  onRefreshProfile: () => void;
  onSignOut: () => void;
}> = ({
  id,
  activeDisplayName,
  roleBadgeLabel,
  discordId,
  inEventView,
  canAccessSiteAdmin,
  isSiteAdmin,
  preferLowResBoardImages,
  debugConsoleLogs,
  isOffline,
  isRefreshingProfile,
  onNavigateSiteAdmin,
  onToggleLowResBoards,
  onToggleDebugConsoleLogs,
  onRefreshProfile,
  onSignOut,
}) => (
  <div
    id={id}
    className="glass-panel"
    style={{
      position: 'absolute',
      top: 'calc(100% + 8px)',
      right: 0,
      width: 'min(240px, calc(100vw - 24px))',
      padding: '0.5rem',
      borderRadius: 'var(--radius-md)',
      boxShadow: 'var(--shadow-lg)',
      border: '1px solid var(--border-subtle)',
      zIndex: 1001,
    }}
  >
    <div
      style={{
        padding: '0.5rem',
        borderBottom: '1px solid var(--border-subtle)',
        marginBottom: '0.35rem',
      }}
    >
      <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>{activeDisplayName}</div>
      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
        {roleBadgeLabel} · ID: {discordId}
      </div>
    </div>

    {inEventView && canAccessSiteAdmin && (
      <button
        type="button"
        onClick={onNavigateSiteAdmin}
        className="btn btn-ghost"
        style={{
          width: '100%',
          justifyContent: 'flex-start',
          fontSize: '0.8rem',
          padding: '0.45rem 0.65rem',
        }}
      >
        <Shield size={14} color="var(--accent-primary)" />
        <span>Site Admin</span>
      </button>
    )}

    <button
      type="button"
      onClick={onToggleLowResBoards}
      aria-pressed={preferLowResBoardImages}
      className="btn btn-ghost"
      style={{
        width: '100%',
        justifyContent: 'space-between',
        fontSize: '0.8rem',
        padding: '0.45rem 0.65rem',
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
        <Gauge
          size={14}
          color={preferLowResBoardImages ? 'var(--accent-primary)' : undefined}
        />
        <span>Low-Res Boards</span>
      </span>
      <span
        style={{
          fontSize: '0.68rem',
          fontWeight: 700,
          padding: '1px 6px',
          borderRadius: '9999px',
          backgroundColor: preferLowResBoardImages
            ? 'rgba(99, 102, 241, 0.2)'
            : 'rgba(148, 163, 184, 0.16)',
          color: preferLowResBoardImages ? 'var(--accent-primary)' : 'var(--text-muted)',
        }}
      >
        {preferLowResBoardImages ? 'ON' : 'OFF'}
      </span>
    </button>

    {isSiteAdmin && (
      <button
        type="button"
        onClick={onToggleDebugConsoleLogs}
        aria-pressed={debugConsoleLogs}
        className="btn btn-ghost"
        style={{
          width: '100%',
          justifyContent: 'space-between',
          fontSize: '0.8rem',
          padding: '0.45rem 0.65rem',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
          <Terminal
            size={14}
            color={debugConsoleLogs ? 'var(--accent-primary)' : undefined}
          />
          <span>Debug Logs</span>
        </span>
        <span
          style={{
            fontSize: '0.68rem',
            fontWeight: 700,
            padding: '1px 6px',
            borderRadius: '9999px',
            backgroundColor: debugConsoleLogs
              ? 'rgba(99, 102, 241, 0.2)'
              : 'rgba(148, 163, 184, 0.16)',
            color: debugConsoleLogs ? 'var(--accent-primary)' : 'var(--text-muted)',
          }}
        >
          {debugConsoleLogs ? 'ON' : 'OFF'}
        </span>
      </button>
    )}

    <button
      type="button"
      onClick={onRefreshProfile}
      disabled={isOffline || isRefreshingProfile}
      className="btn btn-ghost"
      style={{
        width: '100%',
        justifyContent: 'flex-start',
        fontSize: '0.8rem',
        padding: '0.45rem 0.65rem',
      }}
    >
      <RefreshCw size={14} />
      <span>{isRefreshingProfile ? 'Refreshing...' : 'Refresh Discord Profile'}</span>
    </button>

    <button
      type="button"
      onClick={onSignOut}
      className="btn btn-ghost"
      style={{
        width: '100%',
        justifyContent: 'flex-start',
        fontSize: '0.8rem',
        color: 'var(--danger)',
        padding: '0.45rem 0.65rem',
      }}
    >
      <LogOut size={14} />
      <span>Sign Out</span>
    </button>
  </div>
);

export const DesktopNavLinks: React.FC<{
  navItems: NavItemConfig[];
  eventNavItems: NavItemConfig[];
  currentRoute: AppRoute;
  showRulesNavButton: boolean;
  rulesButtonLabel: string;
  showRecapNavButton: boolean;
  recapButtonLabel: string;
  onNavigate: (route: AppRoute) => void;
  onOpenRules: () => void;
  onOpenRecap: () => void;
}> = ({
  navItems,
  eventNavItems,
  currentRoute,
  showRulesNavButton,
  rulesButtonLabel,
  showRecapNavButton,
  recapButtonLabel,
  onNavigate,
  onOpenRules,
  onOpenRecap,
}) => (
  <>
    {navItems
      .filter((item) => item.visible)
      .map((item) => {
        const isActive = currentRoute === item.id;
        return (
          <React.Fragment key={item.id}>
            <button
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={isActive ? 'btn btn-primary' : 'btn btn-ghost'}
              style={{
                padding: '0 0.62rem',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
            {item.id === 'overview' && showRulesNavButton && (
              <button
                type="button"
                onClick={onOpenRules}
                className="btn btn-ghost"
                style={{
                  padding: '0 0.62rem',
                  borderRadius: 'var(--radius-sm)',
                }}
              >
                <BookOpen size={15} />
                <span>{rulesButtonLabel}</span>
              </button>
            )}
            {item.id === 'overview' && showRecapNavButton && (
              <button
                type="button"
                onClick={onOpenRecap}
                className="btn btn-ghost"
                style={{
                  padding: '0 0.62rem',
                  borderRadius: 'var(--radius-sm)',
                }}
              >
                <Presentation size={15} />
                <span>{recapButtonLabel}</span>
              </button>
            )}
          </React.Fragment>
        );
      })}
    {showRulesNavButton &&
      !eventNavItems.some((item) => item.id === 'overview' && item.visible) && (
        <button
          type="button"
          onClick={onOpenRules}
          className="btn btn-ghost"
          style={{
            padding: '0 0.62rem',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <BookOpen size={15} />
          <span>{rulesButtonLabel}</span>
        </button>
      )}
    {showRecapNavButton &&
      !eventNavItems.some((item) => item.id === 'overview' && item.visible) && (
        <button
          type="button"
          onClick={onOpenRecap}
          className="btn btn-ghost"
          style={{
            padding: '0 0.62rem',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <Presentation size={15} />
          <span>{recapButtonLabel}</span>
        </button>
      )}
  </>
);

export const MobileDrawerNavButtons: React.FC<{
  items: NavItemConfig[];
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}> = ({ items, currentRoute, onNavigate }) => (
  <>
    {items.map((item) => {
      const isActive = currentRoute === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onNavigate(item.id)}
          aria-current={isActive ? 'page' : undefined}
          className={
            isActive ? 'btn btn-primary mobile-nav-link' : 'btn btn-ghost mobile-nav-link'
          }
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      );
    })}
  </>
);
