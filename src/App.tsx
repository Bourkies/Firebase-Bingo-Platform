import React, { useEffect } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import { useEventStore } from '@/stores/eventStore';
import { useTeamStore } from '@/stores/teamStore';
import { startConnectionMonitor } from '@/stores/connectionStore';
import {
  applyParsedLocation,
  resolvePendingBareRoute,
  syncLocationToStores,
} from '@/stores/navigation';
import { isEventRoute } from '@/types/ui';
import { isEventMod } from '@/types/user';
import {
  formatDocumentTitle,
  resolveOAuthCallback,
} from '@/domain/navigation';
import { Navbar } from '@/components/layout/Navbar';
import { ConnectionRibbon } from '@/components/layout/ConnectionRibbon';
import { Footer } from '@/components/layout/Footer';
import { ToastContainer } from '@/components/ui/ToastContainer';

const DevLogDock = import.meta.env.DEV
  ? React.lazy(() =>
      import('@/components/ui/DevLogDock').then((m) => ({ default: m.DevLogDock }))
    )
  : null;

import { HomePage } from '@/features/home/HomePage';
import { SiteAdminPage } from '@/features/siteAdmin/SiteAdminPage';
import { BoardPage } from '@/features/board/BoardPage';
import { ScoreboardPage } from '@/features/scoreboard/ScoreboardPage';
import { AdminPage } from '@/features/admin/AdminPage';
import { TeamsPage } from '@/features/teams/TeamsPage';
import { UsersPage } from '@/features/users/UsersPage';
import { SetupPage } from '@/features/setup/SetupPage';

const SandboxPage = import.meta.env.DEV
  ? React.lazy(() =>
      import('@/features/dev/SandboxPage').then((m) => ({ default: m.SandboxPage }))
    )
  : null;

export const App: React.FC = () => {
  const currentRoute = useUIStore((state) => state.currentRoute);
  const pendingBareRoute = useUIStore((state) => state.pendingBareRoute);
  const isLoading = useUIStore((state) => state.isLoading);
  const addToast = useUIStore((state) => state.addToast);

  const initializeAuth = useAuthStore((state) => state.initialize);
  const subscribeEventMembership = useAuthStore((state) => state.subscribeEventMembership);
  const handleOAuthCode = useAuthStore((state) => state.handleOAuthCode);
  const userProfile = useAuthStore((state) => state.userProfile);
  const eventMember = useAuthStore((state) => state.eventMember);

  const activeEventId = useEventStore((state) => state.eventId);
  const isRegistrySettled = useEventStore((state) => state.isRegistrySettled);
  const isEventsSettled = useEventStore((state) => state.isEventsSettled);
  const siteTitle = useEventStore((state) => state.siteTitle);
  const config = useEventStore((state) => state.config);
  const subscribeEventRegistry = useEventStore((state) => state.subscribeEventRegistry);
  const subscribeToEvent = useEventStore((state) => state.subscribeToEvent);
  const subscribePrivateConfig = useEventStore((state) => state.subscribePrivateConfig);
  const subscribeToTeams = useTeamStore((state) => state.subscribeToTeams);

  const inEventView = isEventRoute(currentRoute);
  const isStaffOfActiveEvent = isEventMod(userProfile, eventMember);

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

  // Subscribe to active event config, board tiles, teams, progress, and user event membership when inside an event
  useEffect(() => {
    if (!inEventView || pendingBareRoute) return;
    const unsubEvent = subscribeToEvent(activeEventId);
    const unsubTeams = subscribeToTeams(activeEventId);
    return () => {
      unsubEvent();
      unsubTeams();
    };
  }, [inEventView, pendingBareRoute, activeEventId, subscribeToEvent, subscribeToTeams]);

  useEffect(() => {
    if (!inEventView || pendingBareRoute) return;
    const unsubMember = subscribeEventMembership(activeEventId, userProfile?.uid);
    return () => {
      unsubMember();
    };
  }, [inEventView, pendingBareRoute, activeEventId, userProfile?.uid, subscribeEventMembership]);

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

  const renderActiveView = () => {
    if (pendingBareRoute) {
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
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
              Loading event...
            </p>
          </div>
        </div>
      );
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
        return SandboxPage ? (
          <React.Suspense fallback={null}>
            <SandboxPage />
          </React.Suspense>
        ) : (
          <HomePage />
        );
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
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {renderActiveView()}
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
