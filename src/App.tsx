import React, { useEffect } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import { useEventStore } from '@/stores/eventStore';
import { useTeamStore, type TeamProgressScope } from '@/stores/teamStore';
import { useUsersStore } from '@/stores/usersStore';
import { startConnectionMonitor } from '@/stores/connectionStore';
import { useEventAccessPolicy } from '@/hooks/useEventAccessPolicy';
import {
  applyParsedLocation,
  navigate,
  resolvePendingBareRoute,
  syncLocationToStores,
} from '@/stores/navigation';
import { isEventRoute } from '@/types/ui';
import { isEventMod } from '@/types/user';
import {
  formatDocumentTitle,
  resolveOAuthCallback,
} from '@/domain/navigation';
import {
  applyEventThemeToRoot,
  resolveEventThemeVariables,
} from '@/domain/eventTheme';
import { Navbar } from '@/components/layout/Navbar';
import { ViewAsBanner } from '@/components/layout/ViewAsControls';
import { ConnectionRibbon } from '@/components/layout/ConnectionRibbon';
import { Footer } from '@/components/layout/Footer';
import { ToastContainer } from '@/components/ui/ToastContainer';

const DevLogDock = import.meta.env.DEV
  ? React.lazy(() =>
      import('@/components/ui/DevLogDock').then((m) => ({ default: m.DevLogDock }))
    )
  : null;

import { HomePage } from '@/features/home/HomePage';
import { BoardPage } from '@/features/board/BoardPage';
import { ScoreboardPage } from '@/features/scoreboard/ScoreboardPage';

const SiteAdminPage = React.lazy(() =>
  import('@/features/siteAdmin/SiteAdminPage').then((m) => ({ default: m.SiteAdminPage }))
);
const AdminPage = React.lazy(() =>
  import('@/features/admin/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const TeamsPage = React.lazy(() =>
  import('@/features/teams/TeamsPage').then((m) => ({ default: m.TeamsPage }))
);
const UsersPage = React.lazy(() =>
  import('@/features/users/UsersPage').then((m) => ({ default: m.UsersPage }))
);
const SetupPage = React.lazy(() =>
  import('@/features/setup/SetupPage').then((m) => ({ default: m.SetupPage }))
);

const SandboxPage = import.meta.env.DEV
  ? React.lazy(() =>
      import('@/features/dev/SandboxPage').then((m) => ({ default: m.SandboxPage }))
    )
  : null;

const RoutePlaceholder: React.FC<{ label: string }> = ({ label }) => (
  <div
    style={{
      padding: '3rem 1.5rem',
      maxWidth: '640px',
      margin: '0 auto',
      width: '100%',
      textAlign: 'center',
    }}
  >
    <div className="card" style={{ padding: '2.5rem 1.5rem' }}>
      <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.95rem' }}>{label}</p>
    </div>
  </div>
);

interface RouteErrorBoundaryProps {
  children: React.ReactNode;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
}

class RouteErrorBoundary extends React.Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('Failed to load route view:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            padding: '3rem 1.5rem',
            maxWidth: '640px',
            margin: '0 auto',
            width: '100%',
            textAlign: 'center',
          }}
        >
          <div className="card" style={{ padding: '2.5rem 1.5rem' }}>
            <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem' }}>Unable to load this view</h2>
            <p style={{ margin: '0 0 1.25rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Check your connection or reload the page to fetch the latest version of the app.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export const App: React.FC = () => {
  const currentRoute = useUIStore((state) => state.currentRoute);
  const theme = useUIStore((state) => state.theme);
  const pendingBareRoute = useUIStore((state) => state.pendingBareRoute);
  const viewAs = useUIStore((state) => state.viewAs);
  const clearViewAs = useUIStore((state) => state.clearViewAs);
  const isLoading = useUIStore((state) => state.isLoading);
  const addToast = useUIStore((state) => state.addToast);
  const policy = useEventAccessPolicy();

  const initializeAuth = useAuthStore((state) => state.initialize);
  const subscribeEventMembership = useAuthStore((state) => state.subscribeEventMembership);
  const handleOAuthCode = useAuthStore((state) => state.handleOAuthCode);
  const userProfile = useAuthStore((state) => state.userProfile);
  const eventMember = useAuthStore((state) => state.eventMember);
  const userMemberships = useAuthStore((state) => state.userMemberships);
  const isAuthInitialized = useAuthStore((state) => state.isInitialized);
  const isMembershipsSettled = useAuthStore((state) => state.isMembershipsSettled);

  const activeEventId = useEventStore((state) => state.eventId);
  const events = useEventStore((state) => state.events);
  const isConfigLoaded = useEventStore((state) => state.isConfigLoaded);
  const isRegistrySettled = useEventStore((state) => state.isRegistrySettled);
  const isEventsSettled = useEventStore((state) => state.isEventsSettled);
  const siteTitle = useEventStore((state) => state.siteTitle);
  const config = useEventStore((state) => state.config);
  const subscribeEventRegistry = useEventStore((state) => state.subscribeEventRegistry);
  const subscribeEventConfigOnly = useEventStore((state) => state.subscribeEventConfigOnly);
  const subscribeBoardTilesOnly = useEventStore((state) => state.subscribeBoardTilesOnly);
  const subscribePrivateConfig = useEventStore((state) => state.subscribePrivateConfig);
  const clearBoardDocSubscriptions = useEventStore(
    (state) => state.clearBoardDocSubscriptions
  );
  const subscribeTeamsList = useTeamStore((state) => state.subscribeTeamsList);
  const subscribeTeamProgress = useTeamStore((state) => state.subscribeTeamProgress);
  const subscribeEventAdjustments = useTeamStore(
    (state) => state.subscribeEventAdjustments
  );
  const clearTeamAccessSubscriptions = useTeamStore(
    (state) => state.clearTeamAccessSubscriptions
  );

  const inEventView = isEventRoute(currentRoute);
  const isMembershipsReady =
    isAuthInitialized && (userProfile === null || isMembershipsSettled);
  const activeEventMember =
    userProfile && activeEventId
      ? (userMemberships[activeEventId] ??
          (eventMember?.eventId === activeEventId ? eventMember : null))
      : null;
  const isStaffOfActiveEvent = isEventMod(userProfile, activeEventMember);
  const activeEventMeta = events.find((e) => e.id === activeEventId) ?? null;
  // Mirrors firestore.rules `isEventRestrictedFromPublic`: draft, setupModeEnabled, or hidden archived.
  const isEventRestrictedForCaller =
    !isStaffOfActiveEvent &&
    Boolean(
      (activeEventMeta &&
        (activeEventMeta.status === 'draft' ||
          activeEventMeta.setupModeEnabled ||
          (activeEventMeta.status === 'archived' && activeEventMeta.isHiddenFromHome))) ||
        (isConfigLoaded && config.setupModeEnabled)
    );
  const isEventLoaded = useEventStore((state) => state.isLoaded);

  // Initialize connection monitor, Auth, Global Event Registry, OAuth callback & browser history once at root
  useEffect(() => {
    const stopConnectionMonitor = startConnectionMonitor();
    const unsubscribeAuth = initializeAuth();
    const unsubscribeRegistry = subscribeEventRegistry();

    let storage: Storage | null = null;
    try {
      storage = window.sessionStorage;
    } catch {
      storage = null;
    }

    const oauth = resolveOAuthCallback({
      search: window.location.search,
      currentHash: window.location.hash,
      origin: window.location.origin,
      pathname: window.location.pathname,
      storage,
      isDev: import.meta.env.DEV,
    });

    if (oauth.kind !== 'none') {
      window.history.replaceState({}, document.title, oauth.cleanUrl);
      applyParsedLocation(oauth.parsedLocation);

      if (oauth.kind === 'error') {
        addToast({
          type: 'warning',
          title: oauth.title,
          message: oauth.message,
          duration: 5000,
        });
      } else if (oauth.kind === 'invalid_state') {
        addToast({
          type: 'error',
          title: 'Authentication Failed',
          message: oauth.error,
          duration: 5000,
        });
      } else {
        handleOAuthCode(oauth.code)
          .then((profile) => {
            addToast({
              type: 'success',
              title: 'Discord Login Successful',
              message: `Welcome back, ${profile.displayName}!`,
              duration: 4000,
            });
          })
          .catch((err) => {
            addToast({
              type: 'error',
              title: 'Authentication Failed',
              message: err?.message || 'Could not verify Discord credentials.',
              duration: 5000,
            });
          });
      }
    } else {
      syncLocationToStores();
    }

    window.addEventListener('popstate', syncLocationToStores);
    window.addEventListener('hashchange', syncLocationToStores);

    return () => {
      window.removeEventListener('popstate', syncLocationToStores);
      window.removeEventListener('hashchange', syncLocationToStores);
      stopConnectionMonitor();
      unsubscribeAuth();
      unsubscribeRegistry();
    };
  }, [initializeAuth, subscribeEventRegistry, handleOAuthCode, addToast]);

  // Resolve deferred bare event URLs (e.g. #board, #captain) once registry + events settle
  useEffect(() => {
    if (pendingBareRoute && isRegistrySettled && isEventsSettled) {
      resolvePendingBareRoute();
    }
  }, [pendingBareRoute, isRegistrySettled, isEventsSettled]);

  // Clear cached staff users list whenever the signed-in user changes or logs out
  const clearUsersCache = useUsersStore((state) => state.clearUsersCache);
  const currentUserUid = userProfile?.uid ?? null;
  const prevUserUidRef = React.useRef<string | null>(currentUserUid);
  useEffect(() => {
    if (prevUserUidRef.current !== currentUserUid) {
      prevUserUidRef.current = currentUserUid;
      clearUsersCache();
    }
  }, [currentUserUid, clearUsersCache]);

  // Clear cached per-board & teamAccess listeners when leaving event views
  useEffect(() => {
    if (!inEventView) {
      clearBoardDocSubscriptions();
      clearTeamAccessSubscriptions();
    }
  }, [inEventView, clearBoardDocSubscriptions, clearTeamAccessSubscriptions]);

  // Bind active event membership synchronously from authStore.userMemberships (0 extra Firestore reads)
  useEffect(() => {
    if (!inEventView || pendingBareRoute) return;
    const unsubMember = subscribeEventMembership(activeEventId, userProfile?.uid);
    return () => {
      unsubMember();
    };
  }, [inEventView, pendingBareRoute, activeEventId, userProfile?.uid, subscribeEventMembership]);

  // Effect A: Subscribe to active event config immediately once events registry settles
  useEffect(() => {
    if (!inEventView || pendingBareRoute || !isEventsSettled) return;
    const unsubConfig = subscribeEventConfigOnly(activeEventId);
    return () => {
      unsubConfig();
    };
  }, [inEventView, pendingBareRoute, isEventsSettled, activeEventId, subscribeEventConfigOnly]);

  // Effect B: Subscribe to board tiles once memberships settle (eliminates 20ms skipTiles bounce)
  useEffect(() => {
    if (!inEventView || pendingBareRoute || !isEventsSettled || !isMembershipsReady) return;
    const unsubTiles = subscribeBoardTilesOnly(activeEventId, {
      skipTiles: isEventRestrictedForCaller,
    });
    return () => {
      unsubTiles();
    };
  }, [
    inEventView,
    pendingBareRoute,
    isEventsSettled,
    isMembershipsReady,
    activeEventId,
    isEventRestrictedForCaller,
    subscribeBoardTilesOnly,
  ]);

  // Effect C: Subscribe to teams list independently so progress/scope changes never tear down teams
  useEffect(() => {
    if (!inEventView || pendingBareRoute || !isEventsSettled) return;
    const unsubTeams = subscribeTeamsList(activeEventId);
    return () => {
      unsubTeams();
    };
  }, [inEventView, pendingBareRoute, isEventsSettled, activeEventId, subscribeTeamsList]);

  // Scope progress & adjustments identically (prevents permission-denied list on private/members_only/restricted boards)
  const scopedBoardAccessScope: TeamProgressScope = isEventRestrictedForCaller
    ? 'none'
    : config.boardVisibility === 'members_only' && !isStaffOfActiveEvent && !activeEventMember
      ? 'none'
      : config.boardVisibility === 'private' && !isStaffOfActiveEvent
        ? activeEventMember?.teamId
          ? 'own_team'
          : 'none'
        : 'all';
  const effectiveOwnTeamId =
    scopedBoardAccessScope === 'own_team' ? (activeEventMember?.teamId ?? null) : null;

  // Effect D: Subscribe to team progress once config + memberships are ready
  useEffect(() => {
    if (!inEventView || pendingBareRoute || !isConfigLoaded || !isMembershipsReady) return;
    const unsubProgress = subscribeTeamProgress(activeEventId, {
      progressScope: scopedBoardAccessScope,
      ownTeamId: effectiveOwnTeamId,
    });
    return () => {
      unsubProgress();
    };
  }, [
    inEventView,
    pendingBareRoute,
    isConfigLoaded,
    isMembershipsReady,
    activeEventId,
    scopedBoardAccessScope,
    effectiveOwnTeamId,
    subscribeTeamProgress,
  ]);

  // Effect E: Lifted event adjustments listener shared across Board, Scoreboard, and Admin
  useEffect(() => {
    if (!inEventView || pendingBareRoute || !isConfigLoaded || !isMembershipsReady) return;
    const unsubAdjustments = subscribeEventAdjustments(activeEventId, {
      scope: scopedBoardAccessScope,
      ownTeamId: effectiveOwnTeamId,
    });
    return () => {
      unsubAdjustments();
    };
  }, [
    inEventView,
    pendingBareRoute,
    isConfigLoaded,
    isMembershipsReady,
    activeEventId,
    scopedBoardAccessScope,
    effectiveOwnTeamId,
    subscribeEventAdjustments,
  ]);

  // Subscribe to staff-only private config ONLY for assigned Event Admins/Mods (0 extra reads for players)
  useEffect(() => {
    if (!inEventView || pendingBareRoute || !isStaffOfActiveEvent) return;
    const unsubPrivate = subscribePrivateConfig(activeEventId);
    return () => {
      unsubPrivate();
    };
  }, [
    inEventView,
    pendingBareRoute,
    isStaffOfActiveEvent,
    activeEventId,
    subscribePrivateConfig,
  ]);

  // Sync page document title with current context
  useEffect(() => {
    document.title = formatDocumentTitle({
      route: currentRoute,
      eventPageTitle: config.pageTitle,
      siteTitle,
    });
  }, [currentRoute, config.pageTitle, siteTitle]);

  // Enforce View As lifecycle: clear on leave/event switch/loss of permission, redirect inaccessible staff routes
  useEffect(() => {
    if (!viewAs) return;
    if (
      !inEventView ||
      viewAs.eventId !== activeEventId ||
      (isEventLoaded && !policy.preview.canUse)
    ) {
      clearViewAs();
      return;
    }
    if (!policy.preview.isActive) return;

    const isInaccessibleRoute =
      (currentRoute === 'setup' && !policy.nav.designer) ||
      (currentRoute === 'users' && !policy.nav.users) ||
      (currentRoute === 'admin' && !policy.nav.reviewQueue) ||
      (currentRoute === 'teams' && !policy.nav.teams);

    if (isInaccessibleRoute) {
      navigate('board');
    }
  }, [
    viewAs,
    inEventView,
    activeEventId,
    isEventLoaded,
    currentRoute,
    policy.preview.canUse,
    policy.preview.isActive,
    policy.nav.designer,
    policy.nav.users,
    policy.nav.reviewQueue,
    policy.nav.teams,
    clearViewAs,
  ]);

  // Apply curated event accent theme while inside an event, cleanly restoring defaults outside
  useEffect(() => {
    if (!inEventView) {
      applyEventThemeToRoot({});
      return;
    }
    applyEventThemeToRoot(resolveEventThemeVariables(config.themeOverrides, theme));
    return () => {
      applyEventThemeToRoot({});
    };
  }, [inEventView, config.themeOverrides, theme]);

  const renderActiveView = () => {
    if (pendingBareRoute) {
      return <RoutePlaceholder label="Loading event..." />;
    }

    switch (currentRoute) {
      case 'site-admin':
        return <SiteAdminPage />;
      case 'board':
        return <BoardPage />;
      case 'overview':
        return <ScoreboardPage />;
      case 'admin':
        return <AdminPage />;
      case 'teams':
        return <TeamsPage />;
      case 'users':
        return <UsersPage />;
      case 'setup':
        return <SetupPage />;
      case 'sandbox':
        return SandboxPage ? <SandboxPage /> : <HomePage />;
      case 'home':
      default:
        return <HomePage />;
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {isLoading && <div className="top-loader" />}
      <ConnectionRibbon />
      <Navbar />
      <ViewAsBanner />
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <RouteErrorBoundary key={currentRoute}>
          <React.Suspense fallback={<RoutePlaceholder label="Loading view..." />}>
            {renderActiveView()}
          </React.Suspense>
        </RouteErrorBoundary>
      </main>
      <Footer />
      <ToastContainer />
      {DevLogDock && (
        <React.Suspense fallback={null}>
          <DevLogDock />
        </React.Suspense>
      )}
    </div>
  );
};

export default App;
