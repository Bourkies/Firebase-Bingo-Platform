import React, { useEffect } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import { useEventStore } from '@/stores/eventStore';
import { useTeamStore } from '@/stores/teamStore';
import { isEventRoute, type AppRoute } from '@/types/ui';
import { isEventMod } from '@/types/user';
import {
  consumeAndVerifyOAuthState,
  consumeStoredReturnHash,
} from '@/domain/oauthState';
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

const VALID_ROUTES: AppRoute[] = [
  'home',
  'site-admin',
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
  const eventMember = useAuthStore((state) => state.eventMember);

  const activeEventId = useEventStore((state) => state.eventId);
  const defaultSiteEventId = useEventStore((state) => state.defaultSiteEventId);
  const siteTitle = useEventStore((state) => state.siteTitle);
  const config = useEventStore((state) => state.config);
  const switchEvent = useEventStore((state) => state.switchEvent);
  const subscribeEventRegistry = useEventStore((state) => state.subscribeEventRegistry);
  const subscribeToEvent = useEventStore((state) => state.subscribeToEvent);
  const subscribePrivateConfig = useEventStore((state) => state.subscribePrivateConfig);
  const subscribeToTeams = useTeamStore((state) => state.subscribeToTeams);

  const inEventView = isEventRoute(currentRoute);
  const isStaffOfActiveEvent = isEventMod(userProfile, eventMember);

  // Initialize Auth & Global Event Registry once at root
  useEffect(() => {
    const unsubscribeAuth = initializeAuth();
    const unsubscribeRegistry = subscribeEventRegistry();

    const urlParams = new URLSearchParams(window.location.search);
    const oauthError = urlParams.get('error');
    const oauthErrorDesc = urlParams.get('error_description');
    const code = urlParams.get('code');
    const returnedState = urlParams.get('state');

    const restoreHashAndCleanUrl = (returnHash: string | null) => {
      const targetHash = window.location.hash || returnHash || '';
      const cleanUrl = window.location.origin + window.location.pathname + targetHash;
      window.history.replaceState({}, document.title, cleanUrl);
      if (targetHash) {
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
    };

    if (oauthError) {
      let returnHash: string | null = null;
      try {
        returnHash = consumeStoredReturnHash(window.sessionStorage);
      } catch {
        returnHash = null;
      }
      restoreHashAndCleanUrl(returnHash);
      addToast({
        type: 'warning',
        title: 'Discord Login Cancelled',
        message: oauthErrorDesc || 'Discord authorization was cancelled or denied.',
        duration: 5000,
      });
    } else if (code) {
      let verification: ReturnType<typeof consumeAndVerifyOAuthState>;
      try {
        verification = consumeAndVerifyOAuthState(window.sessionStorage, returnedState);
      } catch {
        verification = {
          valid: false,
          returnHash: null,
          error: 'Could not verify OAuth session state in browser storage.',
        };
      }

      restoreHashAndCleanUrl(verification.returnHash);

      if (!verification.valid) {
        addToast({
          type: 'error',
          title: 'Authentication Failed',
          message: verification.error || 'Invalid or expired OAuth state.',
          duration: 5000,
        });
      } else {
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
    }

    return () => {
      unsubscribeAuth();
      unsubscribeRegistry();
    };
  }, [initializeAuth, subscribeEventRegistry, handleOAuthCode, addToast]);

  // Subscribe to active event config, board tiles, teams, progress, and user event membership when inside an event
  useEffect(() => {
    if (!inEventView) return;
    const unsubEvent = subscribeToEvent(activeEventId);
    const unsubTeams = subscribeToTeams(activeEventId);
    return () => {
      unsubEvent();
      unsubTeams();
    };
  }, [inEventView, activeEventId, subscribeToEvent, subscribeToTeams]);

  useEffect(() => {
    if (!inEventView) return;
    const unsubMember = subscribeEventMembership(activeEventId, userProfile?.uid);
    return () => {
      unsubMember();
    };
  }, [inEventView, activeEventId, userProfile?.uid, subscribeEventMembership]);

  // Subscribe to staff-only private config ONLY for assigned Event Admins/Mods (0 extra reads for players)
  useEffect(() => {
    if (!inEventView || !isStaffOfActiveEvent) return;
    const unsubPrivate = subscribePrivateConfig(activeEventId);
    return () => {
      unsubPrivate();
    };
  }, [inEventView, isStaffOfActiveEvent, activeEventId, subscribePrivateConfig]);

  // Sync page document title with current context
  useEffect(() => {
    if (inEventView) {
      document.title = config.pageTitle || siteTitle || 'OSRS Clan Bingo';
    } else if (currentRoute === 'site-admin') {
      document.title = `Site Admin — ${siteTitle || 'OSRS Clan Bingo'}`;
    } else {
      document.title = siteTitle || 'OSRS Clan Bingo';
    }
  }, [inEventView, currentRoute, config.pageTitle, siteTitle]);

  // Sync URL hash for event routes when activeEventId resolves
  useEffect(() => {
    if (!inEventView || !activeEventId) return;
    const desiredHash = `#event/${activeEventId}/${currentRoute}`;
    if (window.location.hash !== desiredHash) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}${desiredHash}`
      );
    }
  }, [inEventView, activeEventId, currentRoute]);

  // Sync route (and #event/<eventId>/<route>) with URL hash
  useEffect(() => {
    const handleHashChange = () => {
      const rawHash = window.location.hash.replace(/^#\/?/, '');
      if (!rawHash || rawHash === 'home') {
        setCurrentRoute('home');
        return;
      }

      if (rawHash === 'site-admin') {
        setCurrentRoute('site-admin');
        return;
      }

      if (rawHash === 'sandbox') {
        setCurrentRoute(import.meta.env.DEV ? 'sandbox' : 'home');
        return;
      }

      if (rawHash.startsWith('event/')) {
        const parts = rawHash.split('/');
        const targetEvent = parts[1];
        const rawTargetRoute = parts[2] === 'captain' ? 'teams' : parts[2] || 'board';
        const targetRoute = (
          isEventRoute(rawTargetRoute as AppRoute) ? rawTargetRoute : 'board'
        ) as AppRoute;
        if (targetEvent && targetEvent !== useEventStore.getState().eventId) {
          switchEvent(targetEvent);
        }
        setCurrentRoute(targetRoute, targetEvent || useEventStore.getState().eventId);
        return;
      }

      const normalizedHash = rawHash === 'captain' ? 'teams' : rawHash;
      if (isEventRoute(normalizedHash as AppRoute)) {
        const state = useEventStore.getState();
        const fallbackEventId =
          state.defaultSiteEventId && state.defaultSiteEventId !== 'default'
            ? state.defaultSiteEventId
            : state.events.find((e) => e.status === 'active')?.id || state.eventId;
        if (fallbackEventId && fallbackEventId !== state.eventId) {
          switchEvent(fallbackEventId);
        }
        setCurrentRoute(normalizedHash as AppRoute, fallbackEventId);
        return;
      }

      if (VALID_ROUTES.includes(normalizedHash as AppRoute)) {
        setCurrentRoute(normalizedHash as AppRoute);
      } else {
        setCurrentRoute('home');
      }
    };

    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [setCurrentRoute, switchEvent, defaultSiteEventId]);

  const renderActiveView = () => {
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
