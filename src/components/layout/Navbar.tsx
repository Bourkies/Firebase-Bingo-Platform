import React, { useEffect, useId, useRef, useState } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { navigate } from '@/stores/navigation';
import { useAuthStore } from '@/stores/authStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { useEventStore } from '@/stores/eventStore';
import { useEventAccessPolicy } from '@/hooks/useEventAccessPolicy';
import { ViewAsDrawerControl, ViewAsNavButton } from '@/components/layout/ViewAsControls';
import { resolveEventRecapUrl, resolveEventRulesUrl } from '@/domain/eventLifecycle';
import {
  resolveRecapButtonLabel,
  resolveRulesButtonLabel,
  resolveRulesEmbed,
} from '@/utils/rulesEmbed';
import {
  NAVBAR_MOBILE_BREAKPOINT_PX,
  computeDesktopNavbarTwoRow,
  computeMobileNavbarHidden,
} from '@/utils/mobileNavbar';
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
  Menu,
  X,
  Presentation,
} from 'lucide-react';

function getInitialIsMobile(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(`(max-width: ${NAVBAR_MOBILE_BREAKPOINT_PX - 1}px)`).matches;
}

function measureRowChildrenWidth(container: HTMLElement | null, gapPx: number): number {
  if (!container) return 0;
  const children = Array.from(container.children).filter(
    (el): el is HTMLElement => el instanceof HTMLElement
  );
  if (children.length === 0) return 0;
  const totalWidth = children.reduce(
    (sum, child) => sum + child.getBoundingClientRect().width,
    0
  );
  return totalWidth + Math.max(0, children.length - 1) * gapPx;
}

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
  const privateRecapUrl = useEventStore((state) => state.privateRecapUrl);
  const siteTitle = useEventStore((state) => state.siteTitle);
  const eventId = useEventStore((state) => state.eventId);
  const events = useEventStore((state) => state.events);

  const isDbConnected = useConnectionStore((state) => state.isDbConnected);
  const isOnline = useConnectionStore((state) => state.isOnline);

  const mobileDrawerId = useId();
  const headerRef = useRef<HTMLElement | null>(null);
  const desktopShellRef = useRef<HTMLDivElement | null>(null);
  const brandGroupRef = useRef<HTMLDivElement | null>(null);
  const navLinksRef = useRef<HTMLElement | null>(null);
  const adminClusterRef = useRef<HTMLDivElement | null>(null);
  const accountClusterRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const desktopProfileRef = useRef<HTMLDivElement | null>(null);
  const mobileProfileRef = useRef<HTMLDivElement | null>(null);
  const lastScrollYRef = useRef(0);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(getInitialIsMobile);
  const [isDesktopTwoRow, setIsDesktopTwoRow] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNavHidden, setIsNavHidden] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isRefreshingProfile, setIsRefreshingProfile] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [isRecapModalOpen, setIsRecapModalOpen] = useState(false);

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

  const effectiveRecapUrl = resolveEventRecapUrl({
    config,
    privateRecapUrl,
    isRecapProtected: !policy.nav.recap,
    canUsePrivateRecap: policy.preview.isActive
      ? policy.preview.canUsePrivateRecap
      : policy.isEventMod,
  });
  const recapEmbed = effectiveRecapUrl ? resolveRulesEmbed(effectiveRecapUrl) : null;
  const recapButtonLabel = resolveRecapButtonLabel(config.recapLabel);
  const showRecapNavButton = inEventView && policy.nav.recap && Boolean(recapEmbed);

  useEffect(() => {
    setIsRulesModalOpen(false);
    setIsRecapModalOpen(false);
    setIsMobileMenuOpen(false);
    setIsProfileMenuOpen(false);
    setIsNavHidden(false);
  }, [eventId, inEventView, currentRoute]);

  // Sync CSS --navbar-height with the rendered header height (1-row, 2-row medium desktop, or 54px mobile)
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof document === 'undefined') return;

    const updateHeight = () => {
      const h = Math.round(header.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--navbar-height', `${h}px`);
      }
    };

    updateHeight();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateHeight);
      return () => {
        window.removeEventListener('resize', updateHeight);
        document.documentElement.style.removeProperty('--navbar-height');
      };
    }

    const observer = new ResizeObserver(updateHeight);
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--navbar-height');
    };
  }, []);

  // Track responsive breakpoint synced with src/index.css (@media max-width: 1023px)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(`(max-width: ${NAVBAR_MOBILE_BREAKPOINT_PX - 1}px)`);
    const syncViewport = () => {
      const mobile = mq.matches;
      setIsMobileViewport(mobile);
      if (!mobile) {
        setIsMobileMenuOpen(false);
        setIsNavHidden(false);
      }
    };
    syncViewport();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', syncViewport);
      return () => mq.removeEventListener('change', syncViewport);
    }
    mq.addListener(syncViewport);
    return () => mq.removeListener(syncViewport);
  }, []);

  // Headroom-style auto-hide scroll behavior on mobile (< 1024px)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    lastScrollYRef.current = window.scrollY;
    if (!isMobileViewport) {
      setIsNavHidden(false);
      return;
    }

    const isLockedOpen =
    isMobileMenuOpen || isProfileMenuOpen || isRulesModalOpen || isRecapModalOpen;
    if (isLockedOpen) {
      setIsNavHidden(false);
    }

    const handleScroll = () => {
      setIsNavHidden((prevHidden) => {
        const next = computeMobileNavbarHidden({
          currentScrollY: window.scrollY,
          lastScrollY: lastScrollYRef.current,
          isCurrentlyHidden: prevHidden,
          isMobile: isMobileViewport,
          isLockedOpen,
        });
        lastScrollYRef.current = next.nextLastScrollY;
        return next.isHidden;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isMobileViewport, isMobileMenuOpen, isProfileMenuOpen, isRulesModalOpen, isRecapModalOpen]);

  // Sync native <dialog> top-layer modal drawer with React state
  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;

    const shouldOpen = isMobileMenuOpen && isMobileViewport;
    if (shouldOpen) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open && typeof dialog.close === 'function') {
      dialog.close();
    }
  }, [isMobileMenuOpen, isMobileViewport]);

  // Click-outside & Escape dismissal for the compact Profile popover (touch & desktop friendly)
  useEffect(() => {
    if (!isProfileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = desktopProfileRef.current?.contains(target) ?? false;
      const inMobile = mobileProfileRef.current?.contains(target) ?? false;
      if (!inDesktop && !inMobile) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProfileMenuOpen]);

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

  const mobilePrimaryItems = inEventView
    ? eventNavItems.filter((item) => (item.id === 'board' || item.id === 'overview') && item.visible)
    : siteNavItems.filter((item) => item.visible);

  const mobileStaffItems = inEventView
    ? eventNavItems.filter(
        (item) =>
          (item.id === 'admin' || item.id === 'teams' || item.id === 'users' || item.id === 'setup') &&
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

  const toggleProfileMenu = () => {
    setIsProfileMenuOpen((prev) => {
      const next = !prev;
      if (next) {
        setIsMobileMenuOpen(false);
        setIsNavHidden(false);
      }
      return next;
    });
  };

  const toggleMobileMenu = () => {
    setIsMobileMenuOpen((prev) => {
      const next = !prev;
      if (next) {
        setIsProfileMenuOpen(false);
        setIsNavHidden(false);
      }
      return next;
    });
  };

  const navigateFromDrawer = (route: AppRoute) => {
    setIsMobileMenuOpen(false);
    navigate(route);
  };

  const hasDesktopAdminCluster =
    inEventView && (policy.godView.showToggle || policy.preview.canUse);

  // Measure whether all 4 desktop groups fit on 1 row; otherwise use semantic B4 2-row split.
  useEffect(() => {
    if (isMobileViewport || typeof window === 'undefined') {
      setIsDesktopTwoRow(false);
      return;
    }

    const shell = desktopShellRef.current;
    if (!shell) return;

    let rafId: number | null = null;
    const measureFit = () => {
      const availableWidth = shell.clientWidth;
      if (availableWidth <= 0) return;

      const brandWidth = measureRowChildrenWidth(brandGroupRef.current, 10);
      const navWidth = measureRowChildrenWidth(navLinksRef.current, 4);
      const adminWidth = adminClusterRef.current
        ? adminClusterRef.current.getBoundingClientRect().width
        : 0;
      const accountWidth = accountClusterRef.current
        ? accountClusterRef.current.getBoundingClientRect().width
        : 0;
      const groupCount = 3 + (adminWidth > 0 ? 1 : 0);
      const neededWidth =
        brandWidth + navWidth + adminWidth + accountWidth + (groupCount - 1) * 12 + 24;

      setIsDesktopTwoRow((prev) =>
        computeDesktopNavbarTwoRow({
          neededWidth,
          availableWidth,
          isCurrentlyTwoRow: prev,
          isMobile: isMobileViewport,
        })
      );
    };

    const scheduleMeasure = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measureFit();
      });
    };

    scheduleMeasure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', scheduleMeasure);
      return () => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', scheduleMeasure);
      };
    }

    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(shell);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [
    isMobileViewport,
    inEventView,
    currentRoute,
    activeBrandTitle,
    visibleEvents.length,
    showRulesNavButton,
    hasDesktopAdminCluster,
    Boolean(userProfile),
    policy.nav.board,
    policy.nav.scoreboard,
    policy.nav.reviewQueue,
    policy.nav.teams,
    policy.nav.users,
    policy.nav.designer,
    policy.siteAdmin.canAccess,
    policy.godView.isActive,
    policy.preview.isActive,
  ]);

  const connectionStatusPill = (
    <div
      className="navbar-conn-pill"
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
        border: `1px solid ${
          isOnline && isDbConnected ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)'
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
  );

  const profileDropdownContent = userProfile && isProfileMenuOpen ? (
    <div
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
          {roleBadgeLabel} · ID: {userProfile.discordId}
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
            color: preferLowResBoardImages ? 'var(--accent-primary)' : 'var(--text-muted)',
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
              color: debugConsoleLogs ? 'var(--accent-primary)' : 'var(--text-muted)',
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
  ) : null;

  const isHeaderHidden =
    isMobileViewport &&
    isNavHidden &&
    !isMobileMenuOpen &&
    !isProfileMenuOpen &&
    !isRulesModalOpen &&
    !isRecapModalOpen;

  return (
    <>
      <header
        ref={headerRef}
        className={isHeaderHidden ? 'glass-panel site-navbar site-navbar--hidden' : 'glass-panel site-navbar'}
      >
        {/* ==================== DESKTOP (>= 1024px) — B4 Measured 1-Row ↔ Semantic 2-Row ==================== */}
        <div className="navbar-desktop-only">
          <div
            ref={desktopShellRef}
            className={[
              'navbar-desktop-shell',
              isDesktopTwoRow ? 'navbar-desktop-shell--two-row' : 'navbar-desktop-shell--one-row',
              hasDesktopAdminCluster ? '' : 'navbar-desktop-shell--no-admin',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {/* Row 1 Left: Brand + Home + Event Switcher */}
            <div ref={brandGroupRef} className="navbar-brand-group">
              <div
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', minWidth: 0 }}
                onClick={() => navigate('home')}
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
                    {activeBrandTitle}
                  </h1>
                  <div
                    style={{
                      fontSize: '0.68rem',
                      color: 'var(--text-muted)',
                      lineHeight: 1.05,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {inEventView ? config.organizationName || 'Community Platform' : 'Events Directory'}
                  </div>
                </div>
              </div>

              {inEventView && (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: '0 0.5rem', flexShrink: 0 }}
                    onClick={() => navigate('home')}
                    title="Back to all events"
                  >
                    <Home size={14} />
                    <span>Home</span>
                  </button>

                  {visibleEvents.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 1, minWidth: 0 }}>
                      <Calendar size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                      <select
                        aria-label="Switch Event"
                        className="input"
                        value={eventId}
                        onChange={(e) => {
                          navigate('board', { eventId: e.target.value });
                        }}
                        style={{
                          width: 'auto',
                          minWidth: '110px',
                          maxWidth: '195px',
                          padding: '0 0.45rem',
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

            {/* Row 2 Left (or Row 1 beside Brand): Navigation Tabs */}
            <nav
              ref={navLinksRef}
              aria-label="Primary navigation"
              className="navbar-nav-links"
            >
              {navItems
                .filter((item) => item.visible)
                .map((item) => {
                  const isActive = currentRoute === item.id;
                  return (
                    <React.Fragment key={item.id}>
                      <button
                        type="button"
                        onClick={() => navigate(item.id)}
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
                          onClick={() => setIsRulesModalOpen(true)}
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
                    </React.Fragment>
                  );
                })}
              {showRulesNavButton &&
                !eventNavItems.some((item) => item.id === 'overview' && item.visible) && (
                  <button
                    type="button"
                    onClick={() => setIsRulesModalOpen(true)}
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
              {showRecapNavButton && (
                <button
                  type="button"
                  onClick={() => setIsRecapModalOpen(true)}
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
            </nav>

            {/* Row 2 Right (or Row 1 before Account): Event Admin Tools */}
            {hasDesktopAdminCluster && (
              <div ref={adminClusterRef} className="navbar-admin-cluster">
                {policy.godView.showToggle && (
                  <button
                    type="button"
                    onClick={togglePrivilegedViewMode}
                    disabled={!policy.godView.canToggle}
                    className="btn btn-secondary"
                    style={{
                      padding: '0 0.6rem',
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
                        <Lock size={13} />
                        <span>Fair Play (Locked)</span>
                      </>
                    ) : policy.godView.isActive ? (
                      <>
                        <Eye size={13} color="var(--accent-primary)" />
                        <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>God View</span>
                      </>
                    ) : (
                      <>
                        <EyeOff size={13} />
                        <span>Fair Play</span>
                      </>
                    )}
                  </button>
                )}

                {policy.preview.canUse && <ViewAsNavButton />}
              </div>
            )}

            {/* Row 1 Right: Status + Dev Persona + Data Saver + Theme + Single-Line Profile */}
            <div ref={accountClusterRef} className="navbar-account-cluster">
              {connectionStatusPill}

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
                    borderColor: preferLowResBoardImages ? 'var(--accent-primary)' : undefined,
                    color: preferLowResBoardImages ? 'var(--accent-primary)' : undefined,
                  }}
                >
                  <Gauge size={15} />
                </button>
              )}

              {/* Theme Switcher */}
              <button
                type="button"
                onClick={cycleTheme}
                className="btn btn-secondary btn-icon"
                title={`Active Theme: ${theme.toUpperCase()} (Click to toggle)`}
                aria-label="Toggle theme"
              >
                {getThemeIcon()}
              </button>

              {/* User Profile / Discord Login */}
              {userProfile ? (
                <div ref={desktopProfileRef} style={{ position: 'relative' }}>
                  <button
                    type="button"
                    onClick={toggleProfileMenu}
                    aria-expanded={isProfileMenuOpen}
                    aria-haspopup="menu"
                    className="navbar-profile-trigger"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0 0.55rem',
                      borderRadius: 'var(--radius-sm)',
                      cursor: 'pointer',
                      backgroundColor: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid var(--border-subtle)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {activeAvatarUrl && !avatarFailed ? (
                      <img
                        src={activeAvatarUrl}
                        alt={activeDisplayName}
                        onError={() => setAvatarFailed(true)}
                        style={{ width: '20px', height: '20px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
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
                    )}
                    <span style={{ fontWeight: 600 }}>{activeDisplayName}</span>
                    <span style={{ color: 'var(--text-muted)' }}>· {roleBadgeLabel}</span>
                  </button>

                  {profileDropdownContent}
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
          <div
            onClick={() => navigate('home')}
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
              {activeBrandTitle}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
            {userProfile ? (
              <div ref={mobileProfileRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={toggleProfileMenu}
                  aria-label={`Account menu (${activeDisplayName})`}
                  aria-expanded={isProfileMenuOpen}
                  aria-haspopup="menu"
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
                  {activeAvatarUrl && !avatarFailed ? (
                    <img
                      src={activeAvatarUrl}
                      alt={activeDisplayName}
                      onError={() => setAvatarFailed(true)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <User size={16} color="var(--text-primary)" />
                  )}
                </button>

                {profileDropdownContent}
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
              onClick={toggleMobileMenu}
              className="btn btn-secondary btn-icon"
              aria-label="Open navigation menu"
              aria-expanded={isMobileMenuOpen}
              aria-controls={mobileDrawerId}
              style={{
                width: '36px',
                height: '36px',
                padding: 0,
              }}
            >
              {isMobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>
      </header>

      {/* Right-Side Slide-In Mobile Navigation Drawer (Native modal <dialog>) */}
      <dialog
        ref={drawerRef}
        id={mobileDrawerId}
        className="mobile-nav-drawer"
        aria-label="Navigation menu"
        onCancel={(e) => {
          e.preventDefault();
          setIsMobileMenuOpen(false);
        }}
        onClick={(e) => {
          if (e.target === drawerRef.current) {
            setIsMobileMenuOpen(false);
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
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <X size={19} />
            </button>
          </div>

          <div className="mobile-nav-drawer-body">
            {/* Primary Mobile Links */}
            <nav aria-label="Mobile navigation" className="mobile-nav-drawer-section">
              {mobilePrimaryItems.map((item) => {
                const isActive = currentRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateFromDrawer(item.id)}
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

              {showRulesNavButton && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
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
                    setIsMobileMenuOpen(false);
                    setIsRecapModalOpen(true);
                  }}
                  className="btn btn-ghost mobile-nav-link"
                >
                  <Presentation size={17} />
                  <span>{recapButtonLabel}</span>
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

            {/* Event Switcher */}
            {inEventView && visibleEvents.length > 0 && (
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
                  onChange={(e) => {
                    setIsMobileMenuOpen(false);
                    navigate('board', { eventId: e.target.value });
                  }}
                  style={{ fontSize: '0.84rem', padding: '0.45rem 0.6rem' }}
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

            {/* Separated Staff / Desktop Tools Section */}
            {hasMobileStaffSection && (
              <div className="mobile-nav-drawer-section mobile-nav-drawer-divider">
                <div className="mobile-nav-drawer-label">Event Staff · Desktop Tools</div>

                {mobileStaffItems.map((item) => {
                  const isActive = currentRoute === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateFromDrawer(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={
                        isActive
                          ? 'btn btn-primary mobile-nav-link'
                          : 'btn btn-ghost mobile-nav-link'
                      }
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}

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
                      <button
                        type="button"
                        onClick={togglePrivilegedViewMode}
                        disabled={!policy.godView.canToggle}
                        className="btn btn-secondary"
                        style={{
                          width: '100%',
                          justifyContent: 'center',
                          fontSize: '0.78rem',
                          padding: '0.45rem 0.65rem',
                          borderColor: policy.godView.isActive
                            ? 'var(--accent-primary)'
                            : 'var(--border-subtle)',
                          backgroundColor: policy.godView.isActive
                            ? 'rgba(99, 102, 241, 0.15)'
                            : 'transparent',
                        }}
                      >
                        {policy.godView.isLockedByPrivatePolicy ? (
                          <>
                            <Lock size={14} />
                            <span>Fair Play (Locked)</span>
                          </>
                        ) : policy.godView.isActive ? (
                          <>
                            <Eye size={14} color="var(--accent-primary)" />
                            <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
                              God View
                            </span>
                          </>
                        ) : (
                          <>
                            <EyeOff size={14} />
                            <span>Fair Play</span>
                          </>
                        )}
                      </button>
                    )}

                    {policy.preview.canUse && (
                      <ViewAsDrawerControl onComplete={() => setIsMobileMenuOpen(false)} />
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

            {connectionStatusPill}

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
    </>
  );
};
