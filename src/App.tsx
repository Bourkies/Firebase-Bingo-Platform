import React, { useEffect } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import { useEventStore } from '@/stores/eventStore';
import { useTeamStore } from '@/stores/teamStore';
import type { AppRoute } from '@/types/ui';
import { Navbar } from '@/components/layout/Navbar';
import { ConnectionRibbon } from '@/components/layout/ConnectionRibbon';
import { Footer } from '@/components/layout/Footer';
import { ToastContainer } from '@/components/ui/ToastContainer';

const DevLogDock = import.meta.env.DEV
  ? React.lazy(() =>
      import('@/components/ui/DevLogDock').then((m) => ({ default: m.DevLogDock }))
    )
  : null;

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

const VALID_ROUTES: AppRoute[] = [
  'board',
  'overview',
  'admin',
  'teams',
  'users',
  'setup',
  'sandbox',
];

export const App: React.FC = () => {
  const currentRoute = useUIStore((state) => state.currentRoute);
  const setCurrentRoute = useUIStore((state) => state.setCurrentRoute);
  const isLoading = useUIStore((state) => state.isLoading);
  const addToast = useUIStore((state) => state.addToast);

  const initializeAuth = useAuthStore((state) => state.initialize);
  const subscribeEventMembership = useAuthStore((state) => state.subscribeEventMembership);
  const handleOAuthCode = useAuthStore((state) => state.handleOAuthCode);
  const userProfile = useAuthStore((state) => state.userProfile);

  const activeEventId = useEventStore((state) => state.eventId);
  const config = useEventStore((state) => state.config);
  const switchEvent = useEventStore((state) => state.switchEvent);
  const subscribeEventRegistry = useEventStore((state) => state.subscribeEventRegistry);
  const subscribeToEvent = useEventStore((state) => state.subscribeToEvent);
  const subscribeToTeams = useTeamStore((state) => state.subscribeToTeams);

  // Initialize Auth & Global Event Registry once at root
  useEffect(() => {
    const unsubscribeAuth = initializeAuth();
    const unsubscribeRegistry = subscribeEventRegistry();

    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    if (code) {
      const cleanUrl = window.location.origin + window.location.pathname + window.location.hash;
      window.history.replaceState({}, document.title, cleanUrl);

      handleOAuthCode(code)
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

    return () => {
      unsubscribeAuth();
      unsubscribeRegistry();
    };
  }, [initializeAuth, subscribeEventRegistry, handleOAuthCode, addToast]);

  // Subscribe globally to active event config, board tiles, teams, progress, and user event membership
  useEffect(() => {
    const unsubEvent = subscribeToEvent(activeEventId);
    const unsubTeams = subscribeToTeams(activeEventId);
    return () => {
      unsubEvent();
      unsubTeams();
    };
  }, [activeEventId, subscribeToEvent, subscribeToTeams]);

  useEffect(() => {
    const unsubMember = subscribeEventMembership(activeEventId, userProfile?.uid);
    return () => {
      unsubMember();
    };
  }, [activeEventId, userProfile?.uid, subscribeEventMembership]);

  // Sync page document title with active event title
  useEffect(() => {
    if (config.pageTitle) {
      document.title = config.pageTitle;
    }
  }, [config.pageTitle]);

  // Sync route (and optional #event/<eventId>/<route>) with URL hash
  useEffect(() => {
    const handleHashChange = () => {
      const rawHash = window.location.hash.replace(/^#\/?/, '');
      if (!rawHash) {
        setCurrentRoute('board');
        return;
      }

      if (rawHash.startsWith('event/')) {
        const parts = rawHash.split('/');
        const targetEvent = parts[1];
        const rawTargetRoute = parts[2] === 'captain' ? 'teams' : parts[2] || 'board';
        const targetRoute = rawTargetRoute as AppRoute;
        if (targetEvent && targetEvent !== useEventStore.getState().eventId) {
          switchEvent(targetEvent);
        }
        if (VALID_ROUTES.includes(targetRoute)) {
          setCurrentRoute(targetRoute);
        }
        return;
      }

      const normalizedHash = rawHash === 'captain' ? 'teams' : rawHash;
      if (VALID_ROUTES.includes(normalizedHash as AppRoute)) {
        if (normalizedHash === 'sandbox' && !import.meta.env.DEV) {
          setCurrentRoute('board');
          return;
        }
        setCurrentRoute(normalizedHash as AppRoute);
      } else {
        setCurrentRoute('board');
      }
    };

    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [setCurrentRoute, switchEvent]);

  const renderActiveView = () => {
    switch (currentRoute) {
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
          <BoardPage />
        );
      case 'board':
      default:
        return <BoardPage />;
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
