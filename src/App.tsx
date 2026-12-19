import React, { useEffect, useState } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import { useEventStore } from '@/stores/eventStore';
import { useTeamStore } from '@/stores/teamStore';
import type { AppRoute } from '@/types/ui';
import { Navbar } from '@/components/layout/Navbar';
import { ConnectionRibbon } from '@/components/layout/ConnectionRibbon';
import { Footer } from '@/components/layout/Footer';
import { ToastContainer } from '@/components/ui/ToastContainer';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { Sparkles, Check } from 'lucide-react';

const DevLogDock = import.meta.env.DEV
  ? React.lazy(() =>
      import('@/components/ui/DevLogDock').then((m) => ({ default: m.DevLogDock }))
    )
  : null;

import { BoardPage } from '@/features/board/BoardPage';
import { ScoreboardPage } from '@/features/scoreboard/ScoreboardPage';
import { AdminPage } from '@/features/admin/AdminPage';
import { CaptainPage } from '@/features/captain/CaptainPage';
import { UsersPage } from '@/features/users/UsersPage';
import { SetupPage } from '@/features/setup/SetupPage';
import { SandboxPage } from '@/features/dev/SandboxPage';

const VALID_ROUTES: AppRoute[] = [
  'board',
  'overview',
  'admin',
  'captain',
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
  const updateDisplayName = useAuthStore((state) => state.updateDisplayName);

  const activeEventId = useEventStore((state) => state.eventId);
  const config = useEventStore((state) => state.config);
  const switchEvent = useEventStore((state) => state.switchEvent);
  const subscribeEventRegistry = useEventStore((state) => state.subscribeEventRegistry);
  const subscribeToEvent = useEventStore((state) => state.subscribeToEvent);
  const subscribeToTeams = useTeamStore((state) => state.subscribeToTeams);

  const [rsnPromptInput, setRsnPromptInput] = useState('');
  const [isSavingRsn, setIsSavingRsn] = useState(false);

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
        const targetRoute = (parts[2] || 'board') as AppRoute;
        if (targetEvent && targetEvent !== useEventStore.getState().eventId) {
          switchEvent(targetEvent);
        }
        if (VALID_ROUTES.includes(targetRoute)) {
          setCurrentRoute(targetRoute);
        }
        return;
      }

      if (VALID_ROUTES.includes(rawHash as AppRoute)) {
        if (rawHash === 'sandbox' && !import.meta.env.DEV) {
          setCurrentRoute('board');
          return;
        }
        setCurrentRoute(rawHash as AppRoute);
      } else {
        setCurrentRoute('board');
      }
    };

    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [setCurrentRoute, switchEvent]);

  // First-Login RSN / Display Name Prompt check
  const shouldPromptForDisplayName = Boolean(
    config.promptForDisplayNameOnLogin &&
      userProfile &&
      !userProfile.hasSetDisplayName &&
      !userProfile.isNameLocked &&
      !userProfile.isLegacyAccount
  );

  useEffect(() => {
    if (shouldPromptForDisplayName && userProfile) {
      setRsnPromptInput(userProfile.userDisplayNameOverride || userProfile.displayName || '');
    }
  }, [shouldPromptForDisplayName, userProfile]);

  const handleSaveInitialRsn = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingRsn(true);
    try {
      await updateDisplayName(rsnPromptInput.trim(), activeEventId);
      addToast({
        type: 'success',
        title: 'Display Name Saved',
        message: 'Your in-game RSN / display name has been updated.',
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Could Not Save Name',
        message: err?.message || 'Failed to save display name.',
      });
    } finally {
      setIsSavingRsn(false);
    }
  };

  const renderActiveView = () => {
    switch (currentRoute) {
      case 'overview':
        return <ScoreboardPage />;
      case 'admin':
        return <AdminPage />;
      case 'captain':
        return <CaptainPage />;
      case 'users':
        return <UsersPage />;
      case 'setup':
        return <SetupPage />;
      case 'sandbox':
        return import.meta.env.DEV ? <SandboxPage /> : <BoardPage />;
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

      {/* First-Login RSN / Display Name Prompt */}
      <ModalDialog
        isOpen={shouldPromptForDisplayName}
        onClose={() => {}}
        dismissible={false}
        showCloseButton={false}
        maxWidth="480px"
        title={
          <>
            <Sparkles size={20} color="var(--accent-primary)" />
            <span>Welcome! Set Your Display Name / RSN</span>
          </>
        }
        subtitle={
          config.welcomeMessage ||
          'Enter your RuneScape Name (RSN) so teammates and moderators can recognize your submissions.'
        }
      >
        <form onSubmit={handleSaveInitialRsn} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label
              htmlFor="initial-rsn-input"
              style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '6px' }}
            >
              In-Game Name / Display Name Override
            </label>
            <input
              id="initial-rsn-input"
              type="text"
              className="input"
              autoFocus
              value={rsnPromptInput}
              onChange={(e) => setRsnPromptInput(e.target.value)}
              placeholder="e.g. IronBwana"
            />
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '6px' }}>
              Leave blank or keep your Discord name to use your Discord display name. You can update this anytime from your profile menu.
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="submit" className="btn btn-primary" disabled={isSavingRsn}>
              <Check size={16} />
              <span>{isSavingRsn ? 'Saving...' : 'Confirm Display Name'}</span>
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

export default App;
