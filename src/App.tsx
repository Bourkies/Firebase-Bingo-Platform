import React, { useEffect } from 'react';
import { useUIStore } from '@/stores/uiStore';
import type { AppRoute } from '@/types/ui';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { ToastContainer } from '@/components/ui/ToastContainer';

import { BoardPage } from '@/features/board/BoardPage';
import { ScoreboardPage } from '@/features/scoreboard/ScoreboardPage';
import { AdminPage } from '@/features/admin/AdminPage';
import { CaptainPage } from '@/features/captain/CaptainPage';
import { SetupPage } from '@/features/setup/SetupPage';
import { SandboxPage } from '@/features/dev/SandboxPage';

export const App: React.FC = () => {
  const currentRoute = useUIStore((state) => state.currentRoute);
  const setCurrentRoute = useUIStore((state) => state.setCurrentRoute);
  const isLoading = useUIStore((state) => state.isLoading);

  // Sync route with URL hash for browser back/forward and bookmarking
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace(/^#\/?/, '');
      const validRoutes: AppRoute[] = ['board', 'overview', 'admin', 'captain', 'setup', 'sandbox'];
      if (validRoutes.includes(hash as AppRoute)) {
        setCurrentRoute(hash as AppRoute);
      } else if (!hash) {
        setCurrentRoute('board');
      }
    };

    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [setCurrentRoute]);

  const renderActiveView = () => {
    switch (currentRoute) {
      case 'overview':
        return <ScoreboardPage />;
      case 'admin':
        return <AdminPage />;
      case 'captain':
        return <CaptainPage />;
      case 'setup':
        return <SetupPage />;
      case 'sandbox':
        return <SandboxPage />;
      case 'board':
      default:
        return <BoardPage />;
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {isLoading && <div className="top-loader" />}
      <Navbar />
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {renderActiveView()}
      </main>
      <Footer />
      <ToastContainer />
    </div>
  );
};

export default App;
