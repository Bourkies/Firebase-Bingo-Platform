import React, { useState } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore, MOCK_PERSONAS } from '@/stores/authStore';
import { isUserAdmin, isUserMod } from '@/types/user';
import type { AppRoute, ThemeMode } from '@/types/ui';
import { MockUserSwitcher } from '@/components/ui/MockUserSwitcher';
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
  LogIn,
  LogOut,
  Eye,
  EyeOff,
  User,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const currentRoute = useUIStore((state) => state.currentRoute);
  const setCurrentRoute = useUIStore((state) => state.setCurrentRoute);
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const addToast = useUIStore((state) => state.addToast);

  // Auth Store
  const userProfile = useAuthStore((state) => state.userProfile);
  const isMockAuth = useAuthStore((state) => state.isMockAuth);
  const mockPersonaKey = useAuthStore((state) => state.mockPersonaKey);
  const privilegedViewMode = useAuthStore((state) => state.privilegedViewMode);
  const loginWithDiscord = useAuthStore((state) => state.loginWithDiscord);
  const logout = useAuthStore((state) => state.logout);
  const togglePrivilegedViewMode = useAuthStore((state) => state.togglePrivilegedViewMode);

  const [isMockModalOpen, setIsMockModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);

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

  const isPrivileged = isUserMod(userProfile);
  const isAdmin = isUserAdmin(userProfile);

  return (
    <>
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

        {/* Right Controls: Fair Play Toggle + Persona Switcher + Theme Toggle + User Profile */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          {/* Fair Play View Mode Toggle for Admin/Mod */}
          {isPrivileged && (
            <button
              onClick={togglePrivilegedViewMode}
              className="btn btn-secondary"
              style={{
                fontSize: '0.75rem',
                padding: '0.35rem 0.65rem',
                borderColor: privilegedViewMode === 'god_view' ? 'var(--accent-primary)' : 'var(--border-subtle)',
                backgroundColor: privilegedViewMode === 'god_view' ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
              title={
                privilegedViewMode === 'god_view'
                  ? 'God View Active (All tiles visible)'
                  : 'Playing Competitor View Active (Fog of war / Hidden tiles obscured)'
              }
            >
              {privilegedViewMode === 'god_view' ? (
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

          {/* Dev Persona Quick Switcher Button */}
          <button
            onClick={() => setIsMockModalOpen(true)}
            className="btn btn-secondary"
            style={{
              fontSize: '0.75rem',
              padding: '0.35rem 0.65rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              borderColor: isMockAuth ? '#f59e0b' : 'var(--border-subtle)',
              backgroundColor: isMockAuth ? 'rgba(245, 158, 11, 0.12)' : 'transparent',
            }}
            title="Switch Mock Dev Persona"
          >
            <Sparkles size={14} color={isMockAuth ? '#f59e0b' : 'var(--text-muted)'} />
            <span style={{ color: isMockAuth ? '#f59e0b' : 'var(--text-secondary)' }}>
              {isMockAuth && mockPersonaKey
                ? MOCK_PERSONAS[mockPersonaKey]?.badge || 'Mock User'
                : 'Dev Persona'}
            </span>
          </button>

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
              <div
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  padding: '0.25rem 0.5rem',
                  borderRadius: 'var(--radius-sm)',
                  cursor: 'pointer',
                  backgroundColor: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {userProfile.avatarUrl ? (
                  <img
                    src={userProfile.avatarUrl}
                    alt={userProfile.displayName}
                    style={{ width: '26px', height: '26px', borderRadius: '50%' }}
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
                    {userProfile.displayName}
                  </span>
                  <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                    {isAdmin ? 'Admin' : isPrivileged ? 'Moderator' : userProfile.roles[0]}
                  </span>
                </div>
              </div>

              {/* Profile Dropdown Menu */}
              {isProfileMenuOpen && (
                <div
                  className="glass-panel"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    width: '200px',
                    padding: '0.5rem',
                    borderRadius: 'var(--radius-md)',
                    boxShadow: 'var(--shadow-lg)',
                    border: '1px solid var(--border-subtle)',
                    zIndex: 1001,
                  }}
                  onMouseLeave={() => setIsProfileMenuOpen(false)}
                >
                  <div style={{ padding: '0.5rem', borderBottom: '1px solid var(--border-subtle)', marginBottom: '0.35rem' }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>{userProfile.displayName}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>@{userProfile.username}</div>
                  </div>

                  <button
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
                      color: 'var(--status-danger)',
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
              <span>Login</span>
            </button>
          )}
        </div>
      </header>

      {/* Mock Persona Switcher Modal */}
      <MockUserSwitcher
        isOpen={isMockModalOpen}
        onClose={() => setIsMockModalOpen(false)}
      />
    </>
  );
};
