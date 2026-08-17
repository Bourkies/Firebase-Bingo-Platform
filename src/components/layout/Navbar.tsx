import React from 'react';
import { useUIStore } from '@/stores/uiStore';
import type { AppRoute, ThemeMode } from '@/types/ui';
import { 
  LayoutGrid, 
  Trophy, 
  ShieldCheck, 
  Users, 
  Palette, 
  FlaskConical, 
  Sun, 
  Moon, 
  Sparkles,
  LogIn
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const currentRoute = useUIStore((state) => state.currentRoute);
  const setCurrentRoute = useUIStore((state) => state.setCurrentRoute);
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const addToast = useUIStore((state) => state.addToast);

  const navItems: { id: AppRoute; label: string; icon: React.ReactNode }[] = [
    { id: 'board', label: 'Board', icon: <LayoutGrid size={17} /> },
    { id: 'overview', label: 'Scoreboard', icon: <Trophy size={17} /> },
    { id: 'admin', label: 'Review Queue', icon: <ShieldCheck size={17} /> },
    { id: 'captain', label: 'Captains', icon: <Users size={17} /> },
    { id: 'setup', label: 'Designer', icon: <Palette size={17} /> },
    { id: 'sandbox', label: 'Dev Sandbox', icon: <FlaskConical size={17} /> },
  ];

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

  return (
    <header
      className="glass-panel"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 1000,
        height: 'var(--navbar-height)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 1.5rem',
        borderBottom: '1px solid var(--border-subtle)',
        borderRadius: 0,
      }}
    >
      {/* Brand / Logo */}
      <div 
        style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }}
        onClick={() => setCurrentRoute('board')}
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
          <h1 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, letterSpacing: '0.04em' }}>
            RuneScape Bingo
          </h1>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '-2px' }}>
            Community Platform
          </div>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <nav style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
        {navItems.map((item) => {
          const isActive = currentRoute === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setCurrentRoute(item.id)}
              className={isActive ? 'btn btn-primary' : 'btn btn-ghost'}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.85rem',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right Controls: Theme Toggle & Discord Login */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <button
          onClick={cycleTheme}
          className="btn btn-secondary btn-icon"
          title={`Active Theme: ${theme.toUpperCase()} (Click to toggle)`}
          aria-label="Toggle theme"
        >
          {getThemeIcon()}
        </button>

        <button
          onClick={() => {
            addToast({
              type: 'info',
              title: 'Discord Auth',
              message: 'Discord OAuth2 integration will be configured in Phase 4.',
            });
          }}
          className="btn btn-secondary"
          style={{
            padding: '0.45rem 0.85rem',
            borderColor: '#5865F2',
            color: 'var(--text-primary)',
          }}
        >
          <LogIn size={16} color="#5865F2" />
          <span>Login</span>
        </button>
      </div>
    </header>
  );
};
