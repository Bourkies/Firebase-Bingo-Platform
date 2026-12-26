import React, { useEffect, useState } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { navigate } from '@/stores/navigation';
import { useAuthStore } from '@/stores/authStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { useEventStore } from '@/stores/eventStore';
import { useEventAccessPolicy } from '@/hooks/useEventAccessPolicy';
import { ViewAsNavButton } from '@/components/layout/ViewAsControls';
import { resolveEventRulesUrl } from '@/domain/eventLifecycle';
import { resolveRulesButtonLabel, resolveRulesEmbed } from '@/utils/rulesEmbed';
import { RulesDocModal } from '@/components/ui/RulesDocModal';
import { isEventRoute, type AppRoute, type ThemeMode } from '@/types/ui';

const DevPersonaControl = import.meta.env.DEV
  ? React.lazy(() =>
      import('@/components/ui/MockUserSwitcher').then((m) => ({
        default: m.DevPersonaControl,
      }))
    )
  : null;
import {
  LayoutGrid,
  Trophy,
  ShieldCheck,
  Users,
  UserCog,
  Palette,
  FlaskConical,
  Sun,
  Moon,
  Sparkles,
  LogIn,
  LogOut,
  Eye,
  EyeOff,
  User,
  Calendar,
  Lock,
  RefreshCw,
  Home,
  Shield,
  Gauge,
  BookOpen,
  Terminal,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const currentRoute = useUIStore((state) => state.currentRoute);
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const preferLowResBoardImages = useUIStore((state) => state.preferLowResBoardImages);
  const setPreferLowResBoardImages = useUIStore((state) => state.setPreferLowResBoardImages);
  const debugConsoleLogs = useUIStore((state) => state.debugConsoleLogs);
  const setDebugConsoleLogs = useUIStore((state) => state.setDebugConsoleLogs);
  const addToast = useUIStore((state) => state.addToast);

  const userProfile = useAuthStore((state) => state.userProfile);
  const eventMember = useAuthStore((state) => state.eventMember);
  const loginWithDiscord = useAuthStore((state) => state.loginWithDiscord);
  const logout = useAuthStore((state) => state.logout);
  const togglePrivilegedViewMode = useAuthStore((state) => state.togglePrivilegedViewMode);
  const refreshDiscordProfile = useAuthStore((state) => state.refreshDiscordProfile);

  const policy = useEventAccessPolicy();

  const config = useEventStore((state) => state.config);
  const privateRulesUrl = useEventStore((state) => state.privateRulesUrl);
  const siteTitle = useEventStore((state) => state.siteTitle);
  const eventId = useEventStore((state) => state.eventId);
  const events = useEventStore((state) => state.events);

  const isDbConnected = useConnectionStore((state) => state.isDbConnected);
  const isOnline = useConnectionStore((state) => state.isOnline);

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isRefreshingProfile, setIsRefreshingProfile] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);

  const inEventView = isEventRoute(currentRoute);
  const visibleEvents = policy.nav.getVisibleEvents(events, eventId);

  const effectiveRulesUrl = resolveEventRulesUrl({
    config,
    privateRulesUrl,
    isRulesProtected: !policy.nav.rules,
    canUsePrivateRules: policy.isEffectiveGodView || policy.preview.canUsePrivateRules,
  });
  const rulesEmbed = effectiveRulesUrl ? resolveRulesEmbed(effectiveRulesUrl) : null;
  const rulesButtonLabel = resolveRulesButtonLabel(config.rulesLabel);
  const showRulesNavButton = inEventView && policy.nav.rules && Boolean(rulesEmbed);

  useEffect(() => {
    setIsRulesModalOpen(false);
  }, [eventId, inEventView]);

  const siteNavItems: Array<{ id: AppRoute; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'home', label: 'Home', icon: <Home size={17} />, visible: true },
    {
      id: 'site-admin',
      label: 'Site Admin',
      icon: <Shield size={17} />,
      visible: policy.siteAdmin.canAccess,
    },
    {
      id: 'sandbox',
      label: 'Dev Sandbox',
      icon: <FlaskConical size={17} />,
      visible: import.meta.env.DEV,
    },
  ];

  const eventNavItems: Array<{ id: AppRoute; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'board', label: 'Board', icon: <LayoutGrid size={17} />, visible: policy.nav.board },
    {
      id: 'overview',
      label: 'Scoreboard',
      icon: <Trophy size={17} />,
      visible: policy.nav.scoreboard,
    },
    { id: 'admin', label: 'Review Queue', icon: <ShieldCheck size={17} />, visible: policy.nav.reviewQueue },
    {
      id: 'teams',
      label: 'Teams',
      icon: <Users size={17} />,
      visible: policy.nav.teams,
    },
    {
      id: 'users',
      label: 'Users & Roles',
      icon: <UserCog size={17} />,
      visible: policy.nav.users,
    },
    { id: 'setup', label: 'Designer', icon: <Palette size={17} />, visible: policy.nav.designer },
  ];

  const navItems = inEventView ? eventNavItems : siteNavItems;

  const cycleTheme = () => {
    const nextTheme: Record<ThemeMode, ThemeMode> = {
      dark: 'light',
      light: 'australian',
      australian: 'dark',
    };
    const next = nextTheme[theme];
    setTheme(next);
    addToast({
      type: 'info',
      title: 'Theme Changed',
      message: `Switched to ${next.charAt(0).toUpperCase() + next.slice(1)} theme.`,
      duration: 2500,
    });
  };

  const getThemeIcon = () => {
    switch (theme) {
      case 'light':
        return <Sun size={17} />;
      case 'australian':
        return <Sparkles size={17} color="#f59e0b" />;
      case 'dark':
      default:
        return <Moon size={17} />;
    }
  };

  const toggleLowResBoards = () => {
    const next = !preferLowResBoardImages;
    setPreferLowResBoardImages(next);
    addToast({
      type: 'info',
      title: next ? 'Low-Res Boards Enabled' : 'Full-Res Boards Enabled',
      message: next
        ? 'Faster loads & lower memory usage (Data Saver).'
        : 'Loading crisp full-resolution board artwork.',
      duration: 2800,
    });
  };

  const toggleDebugConsoleLogs = () => {
    const next = !debugConsoleLogs;
    setDebugConsoleLogs(next);
    addToast({
      type: 'info',
      title: next ? 'Debug Console Logs Enabled' : 'Debug Console Logs Disabled',
      message: next
        ? 'Browser DevTools console will now output DEBUG logs (persisted locally).'
        : 'Console logging returned to warnings & errors only.',
      duration: 2800,
    });
  };

  const roleBadgeLabel = inEventView
    ? policy.preview.isActive
      ? `Preview: ${policy.roleBadgeLabel}`
      : policy.roleBadgeLabel
    : policy.siteRoleBadgeLabel;

  const activeDisplayName = eventMember?.displayName || userProfile?.displayName || '';
  const activeAvatarUrl = eventMember?.avatarUrl || userProfile?.avatarUrl || null;

  const handleRefreshProfile = async () => {
    if (policy.isOffline) return;
    setIsRefreshingProfile(true);
    try {
      await refreshDiscordProfile(eventId);
      addToast({
        type: 'success',
        title: 'Discord Profile Refreshed',
        message: 'Synced latest Discord profile & server nicknames.',
      });
      setIsProfileMenuOpen(false);
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Refresh Failed',
        message: err instanceof Error ? err.message : 'Unable to refresh Discord profile.',
      });
    } finally {
      setIsRefreshingProfile(false);
    }
  };

  return (
    <>
      <header
        className="glass-panel"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 1000,
          minHeight: 'var(--navbar-height)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          padding: '0.5rem 1.25rem',
          borderBottom: '1px solid var(--border-subtle)',
          borderRadius: 0,
        }}
      >
        {/* Brand / Logo + Event Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
          <div
            style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'pointer' }}
            onClick={() => navigate('home')}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--accent-gradient)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: 'var(--shadow-glow)',
                color: '#fff',
                fontWeight: 800,
                fontSize: '1rem',
              }}
            >
              ⚔️
            </div>
            <div>
              <h1 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, letterSpacing: '0.04em' }}>
                {inEventView ? config.pageTitle || 'RuneScape Bingo' : siteTitle || 'OSRS Clan Bingo'}
              </h1>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '-2px' }}>
                {inEventView ? config.organizationName || 'Community Platform' : 'Events Directory'}
              </div>
            </div>
          </div>

          {inEventView && (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '0.32rem 0.6rem', fontSize: '0.78rem' }}
                onClick={() => navigate('home')}
                title="Back to all events"
              >
                <Home size={15} />
                <span>Home</span>
              </button>

              {visibleEvents.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Calendar size={14} color="var(--text-muted)" />
                  <select
                    aria-label="Switch Event"
                    className="input"
                    value={eventId}
                    onChange={(e) => {
                      navigate('board', { eventId: e.target.value });
                    }}
                    style={{
                      width: 'auto',
                      minWidth: '150px',
                      maxWidth: '220px',
                      padding: '0.25rem 0.5rem',
                      fontSize: '0.78rem',
                    }}
                  >
                    {!visibleEvents.some((ev) => ev.id === eventId) && (
                      <option value={eventId}>{config.pageTitle || eventId}</option>
                    )}
                    {visibleEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}
        </div>

        {/* Main Navigation Tabs */}
        <nav style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const isActive = currentRoute === item.id;
              return (
                <React.Fragment key={item.id}>
                  <button
                    onClick={() => navigate(item.id)}
                    className={isActive ? 'btn btn-primary' : 'btn btn-ghost'}
                    style={{
                      padding: '0.42rem 0.78rem',
                      fontSize: '0.83rem',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                  {item.id === 'overview' && showRulesNavButton && (
                    <button
                      type="button"
                      onClick={() => setIsRulesModalOpen(true)}
                      className="btn btn-ghost"
                      style={{
                        padding: '0.42rem 0.78rem',
                        fontSize: '0.83rem',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      <BookOpen size={17} />
                      <span>{rulesButtonLabel}</span>
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          {showRulesNavButton && !eventNavItems.some((item) => item.id === 'overview' && item.visible) && (
            <button
              type="button"
              onClick={() => setIsRulesModalOpen(true)}
              className="btn btn-ghost"
              style={{
                padding: '0.42rem 0.78rem',
                fontSize: '0.83rem',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <BookOpen size={17} />
              <span>{rulesButtonLabel}</span>
            </button>
          )}
        </nav>

        {/* Right Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap', maxWidth: '100%' }}>
          {inEventView && policy.godView.showToggle && (
            <button
              onClick={togglePrivilegedViewMode}
              disabled={!policy.godView.canToggle}
              className="btn btn-secondary"
              style={{
                fontSize: '0.75rem',
                padding: '0.35rem 0.65rem',
                borderColor: policy.godView.isActive
                  ? 'var(--accent-primary)'
                  : 'var(--border-subtle)',
                backgroundColor: policy.godView.isActive
                  ? 'rgba(99, 102, 241, 0.15)'
                  : 'transparent',
                opacity: policy.godView.canToggle ? 1 : 0.7,
              }}
              title={
                policy.godView.lockedReason ||
                (policy.godView.isActive
                  ? 'God View Active (All tiles & teams visible)'
                  : 'Playing Competitor View Active (Fair-play visibility)')
              }
            >
              {policy.godView.isLockedByPrivatePolicy ? (
                <>
                  <Lock size={14} />
                  <span>Fair Play (Locked)</span>
                </>
              ) : policy.godView.isActive ? (
                <>
                  <Eye size={14} color="var(--accent-primary)" />
                  <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>God View</span>
                </>
              ) : (
                <>
                  <EyeOff size={14} />
                  <span>Fair Play</span>
                </>
              )}
            </button>
          )}

          {inEventView && policy.preview.canUse && <ViewAsNavButton />}

          {/* Connection Status Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              padding: '0.3rem 0.6rem',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.75rem',
              fontWeight: 500,
              backgroundColor:
                isOnline && isDbConnected ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
              border: `1px solid ${isOnline && isDbConnected ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)'
                }`,
              color: isOnline && isDbConnected ? '#34d399' : '#f87171',
            }}
            title={
              isOnline && isDbConnected
                ? 'Firebase Realtime Connected'
                : 'Offline / Database Disconnected'
            }
          >
            <div
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                backgroundColor: isOnline && isDbConnected ? '#10b981' : '#ef4444',
              }}
            />
            <span>{isOnline && isDbConnected ? 'Live' : 'Offline'}</span>
          </div>

          {/* Dev Persona Switcher Button (DEV ONLY) */}
          {DevPersonaControl && (
            <React.Suspense fallback={null}>
              <DevPersonaControl />
            </React.Suspense>
          )}

          {/* Data Saver toggle for logged-out spectators */}
          {!userProfile && (
            <button
              type="button"
              onClick={toggleLowResBoards}
              className="btn btn-secondary btn-icon"
              aria-pressed={preferLowResBoardImages}
              aria-label={
                preferLowResBoardImages
                  ? 'Low-Res Boards enabled — switch to full-res'
                  : 'Enable Low-Res Boards (Data Saver)'
              }
              title={
                preferLowResBoardImages
                  ? 'Low-Res Boards: ON (Data Saver)'
                  : 'Low-Res Boards: OFF (Click for Data Saver)'
              }
              style={{
                borderColor: preferLowResBoardImages
                  ? 'var(--accent-primary)'
                  : undefined,
                color: preferLowResBoardImages
                  ? 'var(--accent-primary)'
                  : undefined,
              }}
            >
              <Gauge size={17} />
            </button>
          )}

          {/* Theme Switcher */}
          <button
            onClick={cycleTheme}
            className="btn btn-secondary btn-icon"
            title={`Active Theme: ${theme.toUpperCase()} (Click to toggle)`}
            aria-label="Toggle theme"
          >
            {getThemeIcon()}
          </button>

          {/* User Profile / Discord Login */}
          {userProfile ? (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  padding: '0.25rem 0.55rem',
                  borderRadius: 'var(--radius-sm)',
                  cursor: 'pointer',
                  backgroundColor: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid var(--border-subtle)',
                  textAlign: 'left',
                }}
              >
                {activeAvatarUrl && !avatarFailed ? (
                  <img
                    src={activeAvatarUrl}
                    alt={activeDisplayName}
                    onError={() => setAvatarFailed(true)}
                    style={{ width: '26px', height: '26px', borderRadius: '50%', objectFit: 'cover' }}
                  />
                ) : (
                  <div
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--accent-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#fff',
                      fontSize: '0.75rem',
                    }}
                  >
                    <User size={14} />
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, lineHeight: 1.1 }}>
                    {activeDisplayName}
                  </span>
                  <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                    {roleBadgeLabel}
                  </span>
                </div>
              </button>

              {isProfileMenuOpen && (
                <div
                  className="glass-panel"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    width: '240px',
                    padding: '0.5rem',
                    borderRadius: 'var(--radius-md)',
                    boxShadow: 'var(--shadow-lg)',
                    border: '1px solid var(--border-subtle)',
                    zIndex: 1001,
                  }}
                  onMouseLeave={() => setIsProfileMenuOpen(false)}
                >
                  <div
                    style={{
                      padding: '0.5rem',
                      borderBottom: '1px solid var(--border-subtle)',
                      marginBottom: '0.35rem',
                    }}
                  >
                    <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                      {activeDisplayName}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      Discord ID: {userProfile.discordId}
                    </div>
                  </div>

                  {inEventView && policy.siteAdmin.canAccess && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        navigate('site-admin');
                      }}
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
                    onClick={toggleLowResBoards}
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
                        color: preferLowResBoardImages
                          ? 'var(--accent-primary)'
                          : 'var(--text-muted)',
                      }}
                    >
                      {preferLowResBoardImages ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  {Boolean(userProfile?.isSiteAdmin) && (
                    <button
                      type="button"
                      onClick={toggleDebugConsoleLogs}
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
                          color: debugConsoleLogs
                            ? 'var(--accent-primary)'
                            : 'var(--text-muted)',
                        }}
                      >
                        {debugConsoleLogs ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleRefreshProfile()}
                    disabled={policy.isOffline || isRefreshingProfile}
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
                    onClick={async () => {
                      setIsProfileMenuOpen(false);
                      await logout();
                      addToast({
                        type: 'info',
                        title: 'Signed Out',
                        message: 'You have been signed out.',
                      });
                    }}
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
              )}
            </div>
          ) : (
            <button
              onClick={() => loginWithDiscord()}
              className="btn btn-secondary"
              style={{
                padding: '0.45rem 0.85rem',
                borderColor: '#5865F2',
                color: 'var(--text-primary)',
              }}
            >
              <LogIn size={16} color="#5865F2" />
              <span>Login with Discord</span>
            </button>
          )}
        </div>
      </header>

      {showRulesNavButton && (
        <RulesDocModal
          isOpen={isRulesModalOpen}
          onClose={() => setIsRulesModalOpen(false)}
          rulesUrl={effectiveRulesUrl}
          title={`${config.pageTitle || 'Event'} — ${rulesButtonLabel}`}
        />
      )}
    </>
  );
};
