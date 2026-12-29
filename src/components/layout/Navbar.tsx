import React, { useEffect, useId, useRef, useState } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { navigate } from '@/stores/navigation';
import { useAuthStore } from '@/stores/authStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { useEventStore } from '@/stores/eventStore';
import { useEventAccessPolicy } from '@/hooks/useEventAccessPolicy';
import { useActiveEventMember } from '@/hooks/useActiveEventMember';
import { ViewAsDrawerControl, ViewAsNavButton } from '@/components/layout/ViewAsControls';
import { useNavbarLayout } from '@/components/layout/useNavbarLayout';
import {
  ConnectionStatusPill,
  DesktopNavLinks,
  EventLifecycleBadge,
  EventTimerPill,
  GodViewToggleButton,
  MobileBrandTimerSubline,
  MobileDrawerEventTimerCard,
  MobileDrawerNavButtons,
  NavbarBrand,
  ProfileAvatar,
  ProfileMenuPopover,
  type NavItemConfig,
} from '@/components/layout/NavbarControls';
import { resolveEventRecapUrl, resolveEventRulesUrl } from '@/domain/eventLifecycle';
import {
  resolveRecapButtonLabel,
  resolveRulesButtonLabel,
  resolveRulesEmbed,
} from '@/utils/rulesEmbed';
import { RulesDocModal } from '@/components/ui/RulesDocModal';
import { WelcomeAnnouncementModal } from '@/components/ui/WelcomeAnnouncementModal';
import {
  hashAnnouncementMessage,
  markWelcomeAnnouncementSeen,
  shouldAutoOpenWelcomeAnnouncement,
} from '@/utils/welcomeAnnouncement';
import { isEventRoute, type AppRoute, type ThemeMode } from '@/types/ui';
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
  Home,
  Shield,
  Gauge,
  BookOpen,
  Menu,
  X,
  Presentation,
  Megaphone,
} from 'lucide-react';

const DevPersonaControl = import.meta.env.DEV
  ? React.lazy(() =>
      import('@/components/ui/MockUserSwitcher').then((m) => ({
        default: m.DevPersonaControl,
      }))
    )
  : null;

export const Navbar: React.FC = () => {
  const currentRoute = useUIStore((state) => state.currentRoute);
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const preferLowResBoardImages = useUIStore((state) => state.preferLowResBoardImages);
  const setPreferLowResBoardImages = useUIStore((state) => state.setPreferLowResBoardImages);
  const debugConsoleLogs = useUIStore((state) => state.debugConsoleLogs);
  const setDebugConsoleLogs = useUIStore((state) => state.setDebugConsoleLogs);
  const pendingRecapEventId = useUIStore((state) => state.pendingRecapEventId);
  const setPendingRecapEventId = useUIStore((state) => state.setPendingRecapEventId);
  const addToast = useUIStore((state) => state.addToast);

  const userProfile = useAuthStore((state) => state.userProfile);
  const eventMember = useActiveEventMember();
  const loginWithDiscord = useAuthStore((state) => state.loginWithDiscord);
  const logout = useAuthStore((state) => state.logout);
  const togglePrivilegedViewMode = useAuthStore((state) => state.togglePrivilegedViewMode);
  const refreshDiscordProfile = useAuthStore((state) => state.refreshDiscordProfile);

  const policy = useEventAccessPolicy();

  const config = useEventStore((state) => state.config);
  const privateRulesUrl = useEventStore((state) => state.privateRulesUrl);
  const privateRecapUrl = useEventStore((state) => state.privateRecapUrl);
  const siteTitle = useEventStore((state) => state.siteTitle);
  const eventId = useEventStore((state) => state.eventId);
  const events = useEventStore((state) => state.events);
  const isEventLoaded = useEventStore((state) => state.isLoaded);

  const isDbConnected = useConnectionStore((state) => state.isDbConnected);
  const isOnline = useConnectionStore((state) => state.isOnline);

  const mobileDrawerId = useId();
  const desktopProfileMenuId = useId();
  const mobileProfileMenuId = useId();

  const [isRefreshingProfile, setIsRefreshingProfile] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [isRecapModalOpen, setIsRecapModalOpen] = useState(false);
  const [isWelcomeModalOpen, setIsWelcomeModalOpen] = useState(false);
  const autoOpenedWelcomeKeyRef = useRef<string | null>(null);

  const inEventView = isEventRoute(currentRoute);

  const effectiveRulesUrl = resolveEventRulesUrl({
    config,
    privateRulesUrl,
    isRulesProtected: !policy.nav.rules,
    canUsePrivateRules: policy.nav.canUsePrivateRules,
  });
  const rulesEmbed = effectiveRulesUrl ? resolveRulesEmbed(effectiveRulesUrl) : null;
  const rulesButtonLabel = resolveRulesButtonLabel(config.rulesLabel);
  const showRulesNavButton = inEventView && policy.nav.rules && Boolean(rulesEmbed);

  const effectiveRecapUrl = resolveEventRecapUrl({
    config,
    privateRecapUrl,
    isRecapProtected: !policy.nav.recap,
    canUsePrivateRecap: policy.nav.canUsePrivateRecap,
  });
  const recapEmbed = effectiveRecapUrl ? resolveRulesEmbed(effectiveRecapUrl) : null;
  const recapButtonLabel = resolveRecapButtonLabel(config.recapLabel);
  const showRecapNavButton = inEventView && policy.nav.recap && Boolean(recapEmbed);

  const welcomeText = config.welcomeMessage?.trim() || '';
  const currentEventStatus = events.find((e) => e.id === eventId)?.status ?? 'active';
  const showWelcomeButton =
    inEventView &&
    Boolean(welcomeText) &&
    !policy.eventAccess.isBlocked &&
    !policy.board.isBlockedByAuth &&
    !policy.board.isBlockedBySetupMode;

  useEffect(() => {
    setIsRulesModalOpen(false);
    setIsRecapModalOpen(false);
  }, [eventId, inEventView, currentRoute]);

  useEffect(() => {
    setIsWelcomeModalOpen(false);
  }, [eventId, inEventView]);

  useEffect(() => {
    if (!pendingRecapEventId) return;
    if (!inEventView) {
      setPendingRecapEventId(null);
      return;
    }
    if (pendingRecapEventId === eventId && showRecapNavButton) {
      setIsRecapModalOpen(true);
      setPendingRecapEventId(null);
    }
  }, [pendingRecapEventId, inEventView, eventId, showRecapNavButton, setPendingRecapEventId]);

  useEffect(() => {
    if (!inEventView || !welcomeText) return;
    const hash = hashAnnouncementMessage(welcomeText);
    const key = `${eventId}:${hash}`;
    if (autoOpenedWelcomeKeyRef.current === key) return;
    if (
      shouldAutoOpenWelcomeAnnouncement({
        eventId,
        route: currentRoute,
        status: currentEventStatus,
        isLoaded: isEventLoaded,
        welcomeMessage: welcomeText,
        isBlockedBySetupMode: policy.board.isBlockedBySetupMode,
        isBlockedByAuth: policy.board.isBlockedByAuth,
        isEventAccessBlocked: policy.eventAccess.isBlocked,
        isPreviewActive: policy.preview.isActive,
        hasPendingRecap: Boolean(pendingRecapEventId),
        isAnyOtherModalOpen: isRulesModalOpen || isRecapModalOpen,
      })
    ) {
      autoOpenedWelcomeKeyRef.current = key;
      setIsWelcomeModalOpen(true);
    }
  }, [
    inEventView,
    eventId,
    currentRoute,
    currentEventStatus,
    isEventLoaded,
    welcomeText,
    policy.board.isBlockedBySetupMode,
    policy.board.isBlockedByAuth,
    policy.eventAccess.isBlocked,
    policy.preview.isActive,
    pendingRecapEventId,
    isRulesModalOpen,
    isRecapModalOpen,
  ]);

  const handleCloseWelcomeModal = () => {
    setIsWelcomeModalOpen(false);
    if (!policy.preview.isActive && welcomeText) {
      markWelcomeAnnouncementSeen(eventId, welcomeText);
    }
  };

  const roleBadgeLabel = inEventView
    ? policy.preview.isActive
      ? `Preview: ${policy.roleBadgeLabel}`
      : policy.roleBadgeLabel
    : policy.siteRoleBadgeLabel;

  const activeDisplayName = eventMember?.displayName || userProfile?.displayName || '';
  const activeAvatarUrl = eventMember?.avatarUrl || userProfile?.avatarUrl || null;
  const activeBrandTitle = inEventView
    ? config.pageTitle || 'RuneScape Bingo'
    : siteTitle || 'OSRS Clan Bingo';

  const showEventTimer =
    inEventView &&
    isEventLoaded &&
    !policy.eventAccess.isBlocked &&
    currentEventStatus !== 'archived' &&
    Boolean(config.startTime || config.endTime);

  const showAdminStatusBadge =
    inEventView &&
    (policy.isEventAdmin || policy.isEventMod) &&
    (currentEventStatus === 'draft' || currentEventStatus === 'archived');

  const hasDesktopAdminCluster =
    inEventView && (showAdminStatusBadge || policy.godView.showToggle || policy.preview.canUse);

  const desktopFitSignature = JSON.stringify([
    inEventView,
    currentRoute,
    activeBrandTitle,
    config.organizationName || '',
    showEventTimer,
    showAdminStatusBadge,
    currentEventStatus,
    showRulesNavButton,
    rulesButtonLabel,
    showRecapNavButton,
    recapButtonLabel,
    showWelcomeButton,
    hasDesktopAdminCluster,
    Boolean(userProfile),
    activeDisplayName,
    roleBadgeLabel,
    policy.nav.board,
    policy.nav.scoreboard,
    policy.nav.reviewQueue,
    policy.nav.teams,
    policy.nav.users,
    policy.nav.designer,
    policy.siteAdmin.canAccess,
    policy.godView.showToggle,
    policy.godView.isActive,
    policy.godView.isLockedByPrivatePolicy,
    policy.preview.canUse,
    policy.preview.isActive,
    import.meta.env.DEV,
  ]);

  const layout = useNavbarLayout({
    routeKey: currentRoute,
    eventId,
    inEventView,
    isModalOpen: isRulesModalOpen || isRecapModalOpen || isWelcomeModalOpen,
    desktopFitSignature,
  });

  const siteNavItems: NavItemConfig[] = [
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

  const eventNavItems: NavItemConfig[] = [
    { id: 'board', label: 'Board', icon: <LayoutGrid size={17} />, visible: policy.nav.board },
    {
      id: 'overview',
      label: 'Scoreboard',
      icon: <Trophy size={17} />,
      visible: policy.nav.scoreboard,
    },
    {
      id: 'admin',
      label: 'Review Queue',
      icon: <ShieldCheck size={17} />,
      visible: policy.nav.reviewQueue,
    },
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

  const mobilePrimaryItems = inEventView
    ? eventNavItems.filter(
        (item) => (item.id === 'board' || item.id === 'overview') && item.visible
      )
    : siteNavItems.filter((item) => item.visible);

  const mobileStaffItems = inEventView
    ? eventNavItems.filter(
        (item) =>
          (item.id === 'admin' ||
            item.id === 'teams' ||
            item.id === 'users' ||
            item.id === 'setup') &&
          item.visible
      )
    : [];

  const hasMobileStaffSection =
    inEventView &&
    (mobileStaffItems.length > 0 ||
      policy.siteAdmin.canAccess ||
      policy.godView.showToggle ||
      policy.preview.canUse);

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

  const themeLabel = theme.charAt(0).toUpperCase() + theme.slice(1);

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
      layout.setIsProfileMenuOpen(false);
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

  const handleSignOut = async () => {
    layout.setIsProfileMenuOpen(false);
    await logout();
    addToast({
      type: 'info',
      title: 'Signed Out',
      message: 'You have been signed out.',
    });
  };

  const navigateFromDrawer = (route: AppRoute) => {
    layout.setIsMobileMenuOpen(false);
    navigate(route);
  };

  const renderProfileMenu = (id: string) =>
    userProfile && layout.isProfileMenuOpen ? (
      <ProfileMenuPopover
        id={id}
        activeDisplayName={activeDisplayName}
        roleBadgeLabel={roleBadgeLabel}
        discordId={userProfile.discordId}
        inEventView={inEventView}
        canAccessSiteAdmin={policy.siteAdmin.canAccess}
        isSiteAdmin={Boolean(userProfile.isSiteAdmin)}
        preferLowResBoardImages={preferLowResBoardImages}
        debugConsoleLogs={debugConsoleLogs}
        isOffline={policy.isOffline}
        isRefreshingProfile={isRefreshingProfile}
        onNavigateSiteAdmin={() => {
          layout.setIsProfileMenuOpen(false);
          navigate('site-admin');
        }}
        onToggleLowResBoards={toggleLowResBoards}
        onToggleDebugConsoleLogs={toggleDebugConsoleLogs}
        onRefreshProfile={() => void handleRefreshProfile()}
        onSignOut={() => void handleSignOut()}
      />
    ) : null;

  return (
    <>
      <header
        ref={layout.refs.headerRef}
        className={
          layout.isHeaderHidden
            ? 'glass-panel site-navbar site-navbar--hidden'
            : 'glass-panel site-navbar'
        }
      >
        {/* ==================== DESKTOP (>= 1024px) — B4 Measured 1-Row ↔ Semantic 2-Row ==================== */}
        <div className="navbar-desktop-only">
          <div
            ref={layout.refs.desktopShellRef}
            className={[
              'navbar-desktop-shell',
              layout.isDesktopTwoRow
                ? 'navbar-desktop-shell--two-row'
                : 'navbar-desktop-shell--one-row',
              hasDesktopAdminCluster ? '' : 'navbar-desktop-shell--no-admin',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {/* Row 1 Left: Brand + Event Timer */}
            <div ref={layout.refs.brandGroupRef} className="navbar-brand-group">
              <NavbarBrand
                variant="desktop"
                title={activeBrandTitle}
                subtitle={
                  inEventView ? config.organizationName || 'Community Platform' : 'Events Directory'
                }
                showBackCue={inEventView}
                onClick={() => navigate('home')}
              />

              {showEventTimer && (
                <EventTimerPill
                  startTime={config.startTime}
                  endTime={config.endTime}
                  status={currentEventStatus}
                />
              )}
            </div>

            {/* Row 2 Left (or Row 1 beside Brand): Navigation Tabs */}
            <nav
              ref={layout.refs.navLinksRef}
              aria-label="Primary navigation"
              className="navbar-nav-links"
            >
              <DesktopNavLinks
                navItems={navItems}
                eventNavItems={eventNavItems}
                currentRoute={currentRoute}
                showRulesNavButton={showRulesNavButton}
                rulesButtonLabel={rulesButtonLabel}
                showRecapNavButton={showRecapNavButton}
                recapButtonLabel={recapButtonLabel}
                onNavigate={(route) => navigate(route)}
                onOpenRules={() => setIsRulesModalOpen(true)}
                onOpenRecap={() => setIsRecapModalOpen(true)}
              />
            </nav>

            {/* Row 2 Right (or Row 1 before Account): Event Admin Tools */}
            {hasDesktopAdminCluster && (
              <div ref={layout.refs.adminClusterRef} className="navbar-admin-cluster">
                {showAdminStatusBadge && <EventLifecycleBadge status={currentEventStatus} />}

                {policy.godView.showToggle && (
                  <GodViewToggleButton
                    variant="desktop"
                    canToggle={policy.godView.canToggle}
                    isActive={policy.godView.isActive}
                    isLockedByPrivatePolicy={policy.godView.isLockedByPrivatePolicy}
                    lockedReason={policy.godView.lockedReason}
                    onToggle={togglePrivilegedViewMode}
                  />
                )}

                {policy.preview.canUse && <ViewAsNavButton />}
              </div>
            )}

            {/* Row 1 Right: Status + Dev Persona + Data Saver + Theme + Single-Line Profile */}
            <div ref={layout.refs.accountClusterRef} className="navbar-account-cluster">
              <ConnectionStatusPill
                isOnline={isOnline}
                isDbConnected={isDbConnected}
                variant="dot"
              />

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
                  className="btn btn-secondary btn-icon nav-tip"
                  data-tip={
                    preferLowResBoardImages
                      ? 'Low-Res Boards: ON (Data Saver)'
                      : 'Low-Res Boards: OFF (Data Saver)'
                  }
                  aria-pressed={preferLowResBoardImages}
                  aria-label={
                    preferLowResBoardImages
                      ? 'Low-Res Boards enabled — switch to full-res'
                      : 'Enable Low-Res Boards (Data Saver)'
                  }
                  style={{
                    borderColor: preferLowResBoardImages ? 'var(--accent-primary)' : undefined,
                    color: preferLowResBoardImages ? 'var(--accent-primary)' : undefined,
                  }}
                >
                  <Gauge size={15} />
                </button>
              )}

              {/* Event Announcement Popup Button */}
              {showWelcomeButton && (
                <button
                  type="button"
                  onClick={() => setIsWelcomeModalOpen(true)}
                  className="btn btn-secondary btn-icon nav-tip"
                  data-tip="Event Announcement"
                  aria-label="Open event announcement"
                >
                  <Megaphone size={16} />
                </button>
              )}

              {/* Theme Switcher */}
              <button
                type="button"
                onClick={cycleTheme}
                className="btn btn-secondary btn-icon nav-tip"
                data-tip={`Theme: ${themeLabel} (Click to switch)`}
                aria-label="Toggle theme"
              >
                {getThemeIcon()}
              </button>

              {/* User Profile / Discord Login */}
              {userProfile ? (
                <div ref={layout.refs.desktopProfileRef} style={{ position: 'relative' }}>
                  <button
                    type="button"
                    onClick={layout.toggleProfileMenu}
                    aria-expanded={layout.isProfileMenuOpen}
                    aria-controls={desktopProfileMenuId}
                    className="navbar-profile-trigger"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0 0.55rem',
                      borderRadius: 'var(--radius-sm)',
                      cursor: 'pointer',
                      backgroundColor: 'var(--bg-surface-elevated)',
                      border: '1px solid var(--border-subtle)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <ProfileAvatar
                      variant="desktop"
                      avatarUrl={activeAvatarUrl}
                      displayName={activeDisplayName}
                    />
                    <span style={{ fontWeight: 600 }}>{activeDisplayName}</span>
                    <span style={{ color: 'var(--text-muted)' }}>· {roleBadgeLabel}</span>
                  </button>

                  {renderProfileMenu(desktopProfileMenuId)}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => loginWithDiscord()}
                  className="btn btn-secondary"
                  style={{
                    padding: '0 0.7rem',
                    borderColor: '#5865F2',
                    color: 'var(--text-primary)',
                  }}
                >
                  <LogIn size={14} color="#5865F2" />
                  <span>Login with Discord</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ==================== MOBILE (< 1024px) ==================== */}
        <div className="navbar-mobile-only">
          <NavbarBrand
            variant="mobile"
            title={activeBrandTitle}
            showBackCue={inEventView}
            mobileSubline={
              showEventTimer ? (
                <MobileBrandTimerSubline
                  startTime={config.startTime}
                  endTime={config.endTime}
                  status={currentEventStatus}
                />
              ) : undefined
            }
            onClick={() => navigate('home')}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
            {userProfile ? (
              <div ref={layout.refs.mobileProfileRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={layout.toggleProfileMenu}
                  aria-label={`Account menu (${activeDisplayName})`}
                  aria-expanded={layout.isProfileMenuOpen}
                  aria-controls={mobileProfileMenuId}
                  style={{
                    width: '34px',
                    height: '34px',
                    padding: 0,
                    borderRadius: '50%',
                    border: '1px solid var(--border-strong)',
                    backgroundColor: 'var(--bg-surface-elevated)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    cursor: 'pointer',
                  }}
                >
                  <ProfileAvatar
                    variant="mobile"
                    avatarUrl={activeAvatarUrl}
                    displayName={activeDisplayName}
                  />
                </button>

                {renderProfileMenu(mobileProfileMenuId)}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => loginWithDiscord()}
                className="btn btn-secondary"
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.78rem',
                  borderColor: '#5865F2',
                  color: 'var(--text-primary)',
                }}
              >
                <LogIn size={14} color="#5865F2" />
                <span>Login</span>
              </button>
            )}

            <button
              type="button"
              onClick={layout.toggleMobileMenu}
              className="btn btn-secondary btn-icon"
              aria-label="Open navigation menu"
              aria-expanded={layout.isMobileMenuOpen}
              aria-controls={mobileDrawerId}
              style={{
                width: '36px',
                height: '36px',
                padding: 0,
              }}
            >
              {layout.isMobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>
      </header>

      {/* Right-Side Slide-In Mobile Navigation Drawer (Native modal <dialog>) */}
      <dialog
        ref={layout.refs.drawerRef}
        id={mobileDrawerId}
        className="mobile-nav-drawer"
        aria-label="Navigation menu"
        onCancel={(e) => {
          e.preventDefault();
          layout.setIsMobileMenuOpen(false);
        }}
        onClick={(e) => {
          if (e.target === layout.refs.drawerRef.current) {
            layout.setIsMobileMenuOpen(false);
          }
        }}
      >
        <div className="mobile-nav-drawer-sheet">
          <div className="mobile-nav-drawer-header">
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: '0.96rem',
                  fontWeight: 700,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {activeBrandTitle}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {userProfile ? `${activeDisplayName} · ${roleBadgeLabel}` : 'Spectator Mode'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Close navigation menu"
              autoFocus
              onClick={() => layout.setIsMobileMenuOpen(false)}
            >
              <X size={19} />
            </button>
          </div>

          <div className="mobile-nav-drawer-body">
            {showAdminStatusBadge && (
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <EventLifecycleBadge status={currentEventStatus} />
              </div>
            )}

            {showEventTimer && (
              <MobileDrawerEventTimerCard
                startTime={config.startTime}
                endTime={config.endTime}
                status={currentEventStatus}
              />
            )}

            {/* Primary Mobile Links */}
            <nav aria-label="Mobile navigation" className="mobile-nav-drawer-section">
              <MobileDrawerNavButtons
                items={mobilePrimaryItems}
                currentRoute={currentRoute}
                onNavigate={navigateFromDrawer}
              />

              {showRulesNavButton && (
                <button
                  type="button"
                  onClick={() => {
                    layout.setIsMobileMenuOpen(false);
                    setIsRulesModalOpen(true);
                  }}
                  className="btn btn-ghost mobile-nav-link"
                >
                  <BookOpen size={17} />
                  <span>{rulesButtonLabel}</span>
                </button>
              )}

              {showRecapNavButton && (
                <button
                  type="button"
                  onClick={() => {
                    layout.setIsMobileMenuOpen(false);
                    setIsRecapModalOpen(true);
                  }}
                  className="btn btn-ghost mobile-nav-link"
                >
                  <Presentation size={17} />
                  <span>{recapButtonLabel}</span>
                </button>
              )}

              {showWelcomeButton && (
                <button
                  type="button"
                  onClick={() => {
                    layout.setIsMobileMenuOpen(false);
                    setIsWelcomeModalOpen(true);
                  }}
                  className="btn btn-ghost mobile-nav-link"
                >
                  <Megaphone size={17} />
                  <span>Announcement</span>
                </button>
              )}

              {inEventView && (
                <button
                  type="button"
                  onClick={() => navigateFromDrawer('home')}
                  className="btn btn-ghost mobile-nav-link"
                >
                  <Home size={17} />
                  <span>Home (All Events)</span>
                </button>
              )}
            </nav>

            {/* Separated Staff / Desktop Tools Section */}
            {hasMobileStaffSection && (
              <div className="mobile-nav-drawer-section mobile-nav-drawer-divider">
                <div className="mobile-nav-drawer-label">Event Staff · Desktop Tools</div>

                <MobileDrawerNavButtons
                  items={mobileStaffItems}
                  currentRoute={currentRoute}
                  onNavigate={navigateFromDrawer}
                />

                {policy.siteAdmin.canAccess && (
                  <button
                    type="button"
                    onClick={() => navigateFromDrawer('site-admin')}
                    className="btn btn-ghost mobile-nav-link"
                  >
                    <Shield size={17} color="var(--accent-primary)" />
                    <span>Site Admin</span>
                  </button>
                )}

                {(policy.godView.showToggle || policy.preview.canUse) && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                      marginTop: '0.35rem',
                    }}
                  >
                    {policy.godView.showToggle && (
                      <GodViewToggleButton
                        variant="mobile"
                        canToggle={policy.godView.canToggle}
                        isActive={policy.godView.isActive}
                        isLockedByPrivatePolicy={policy.godView.isLockedByPrivatePolicy}
                        lockedReason={policy.godView.lockedReason}
                        onToggle={togglePrivilegedViewMode}
                      />
                    )}

                    {policy.preview.canUse && (
                      <ViewAsDrawerControl onComplete={() => layout.setIsMobileMenuOpen(false)} />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Utility Footer */}
          <div className="mobile-nav-drawer-footer">
            <button
              type="button"
              onClick={cycleTheme}
              className="btn btn-secondary"
              style={{ fontSize: '0.78rem', padding: '0.38rem 0.65rem' }}
            >
              {getThemeIcon()}
              <span>{themeLabel}</span>
            </button>

            {!userProfile && (
              <button
                type="button"
                onClick={toggleLowResBoards}
                aria-pressed={preferLowResBoardImages}
                className="btn btn-secondary"
                style={{
                  fontSize: '0.78rem',
                  padding: '0.38rem 0.65rem',
                  borderColor: preferLowResBoardImages ? 'var(--accent-primary)' : undefined,
                  color: preferLowResBoardImages ? 'var(--accent-primary)' : undefined,
                }}
              >
                <Gauge size={14} />
                <span>Data Saver: {preferLowResBoardImages ? 'ON' : 'OFF'}</span>
              </button>
            )}

            <ConnectionStatusPill
              isOnline={isOnline}
              isDbConnected={isDbConnected}
              variant="label"
            />

            {DevPersonaControl && (
              <React.Suspense fallback={null}>
                <DevPersonaControl />
              </React.Suspense>
            )}
          </div>
        </div>
      </dialog>

      {showRulesNavButton && (
        <RulesDocModal
          isOpen={isRulesModalOpen}
          onClose={() => setIsRulesModalOpen(false)}
          rulesUrl={effectiveRulesUrl}
          title={`${config.pageTitle || 'Event'} — ${rulesButtonLabel}`}
        />
      )}

      {showRecapNavButton && (
        <RulesDocModal
          isOpen={isRecapModalOpen}
          onClose={() => setIsRecapModalOpen(false)}
          rulesUrl={effectiveRecapUrl}
          title={`${config.pageTitle || 'Event'} — ${recapButtonLabel}`}
        />
      )}

      {showWelcomeButton && (
        <WelcomeAnnouncementModal
          isOpen={isWelcomeModalOpen}
          onClose={handleCloseWelcomeModal}
          eventTitle={config.pageTitle || 'Event'}
          message={welcomeText}
        />
      )}
    </>
  );
};
