import React, { useState } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore, DEV_PERSONAS } from '@/stores/authStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { useEventStore } from '@/stores/eventStore';
import {
  isSiteAdmin,
  isEventAdmin,
  isEventMod,
  isEventCaptain,
  resolveDisplayNameWithSource,
} from '@/types/user';
import type { AppRoute, ThemeMode } from '@/types/ui';
import { MockUserSwitcher } from '@/components/ui/MockUserSwitcher';
import { ModalDialog } from '@/components/ui/ModalDialog';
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
  Edit3,
  Lock,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const currentRoute = useUIStore((state) => state.currentRoute);
  const setCurrentRoute = useUIStore((state) => state.setCurrentRoute);
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const addToast = useUIStore((state) => state.addToast);

  const userProfile = useAuthStore((state) => state.userProfile);
  const eventMember = useAuthStore((state) => state.eventMember);
  const isMockAuth = useAuthStore((state) => state.isMockAuth);
  const mockPersonaKey = useAuthStore((state) => state.mockPersonaKey);
  const privilegedViewMode = useAuthStore((state) => state.privilegedViewMode);
  const loginWithDiscord = useAuthStore((state) => state.loginWithDiscord);
  const logout = useAuthStore((state) => state.logout);
  const togglePrivilegedViewMode = useAuthStore((state) => state.togglePrivilegedViewMode);
  const updateDisplayName = useAuthStore((state) => state.updateDisplayName);

  const config = useEventStore((state) => state.config);
  const eventId = useEventStore((state) => state.eventId);
  const events = useEventStore((state) => state.events);
  const switchEvent = useEventStore((state) => state.switchEvent);

  const isDbConnected = useConnectionStore((state) => state.isDbConnected);
  const isOnline = useConnectionStore((state) => state.isOnline);

  const [isMockModalOpen, setIsMockModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNameModalOpen, setIsNameModalOpen] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);

  const siteAdmin = isSiteAdmin(userProfile);
  const eventAdmin = isEventAdmin(userProfile, eventMember);
  const eventMod = isEventMod(userProfile, eventMember);
  const eventCaptain = isEventCaptain(userProfile, eventMember);

  const navItems: Array<{ id: AppRoute; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'board', label: 'Board', icon: <LayoutGrid size={17} />, visible: true },
    {
      id: 'overview',
      label: 'Scoreboard',
      icon: <Trophy size={17} />,
      visible: config.showScoreboard !== false || eventMod,
    },
    { id: 'admin', label: 'Review Queue', icon: <ShieldCheck size={17} />, visible: eventMod },
    {
      id: 'captain',
      label: 'Captains',
      icon: <Users size={17} />,
      visible: eventCaptain || eventAdmin,
    },
    {
      id: 'users',
      label: 'Users & Roles',
      icon: <UserCog size={17} />,
      visible: siteAdmin || eventAdmin || eventCaptain,
    },
    { id: 'setup', label: 'Designer', icon: <Palette size={17} />, visible: eventAdmin },
    {
      id: 'sandbox',
      label: 'Dev Sandbox',
      icon: <FlaskConical size={17} />,
      visible: import.meta.env.DEV,
    },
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

  const roleBadgeLabel = siteAdmin
    ? 'Site Admin'
    : eventAdmin
    ? 'Event Admin'
    : eventMod
    ? 'Event Mod'
    : eventCaptain
    ? 'Captain'
    : 'Player';

  const openNameModal = () => {
    setIsProfileMenuOpen(false);
    setNameInput(userProfile?.userDisplayNameOverride || '');
    setIsNameModalOpen(true);
  };

  const handleSaveNameOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingName(true);
    try {
      await updateDisplayName(nameInput, eventId);
      addToast({
        type: 'success',
        title: 'Display Name Updated',
        message: nameInput.trim()
          ? `Display name override set to "${nameInput.trim()}".`
          : 'User display name override cleared.',
      });
      setIsNameModalOpen(false);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err?.message || 'Unable to update display name.',
      });
    } finally {
      setIsSavingName(false);
    }
  };

  const nameInfo = userProfile ? resolveDisplayNameWithSource(userProfile) : null;

  return (
    <>
      <header
        className="glass-panel"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 1000,
          minHeight: 'var(--navbar-height)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          padding: '0.5rem 1.25rem',
          borderBottom: '1px solid var(--border-subtle)',
          borderRadius: 0,
        }}
      >
        {/* Brand / Logo + Event Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
          <div
            style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'pointer' }}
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
              <h1 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, letterSpacing: '0.04em' }}>
                {config.pageTitle || 'RuneScape Bingo'}
              </h1>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '-2px' }}>
                {config.organizationName || 'Community Platform'}
              </div>
            </div>
          </div>

          {events.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Calendar size={14} color="var(--text-muted)" />
              <select
                aria-label="Switch Event"
                className="input"
                value={eventId}
                onChange={(e) => switchEvent(e.target.value)}
                style={{
                  width: 'auto',
                  minWidth: '150px',
                  maxWidth: '220px',
                  padding: '0.25rem 0.5rem',
                  fontSize: '0.78rem',
                }}
              >
                {!events.some((ev) => ev.id === eventId) && (
                  <option value={eventId}>{config.pageTitle || eventId}</option>
                )}
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.status})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Main Navigation Tabs */}
        <nav style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const isActive = currentRoute === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setCurrentRoute(item.id)}
                  className={isActive ? 'btn btn-primary' : 'btn btn-ghost'}
                  style={{
                    padding: '0.42rem 0.78rem',
                    fontSize: '0.83rem',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>

        {/* Right Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          {eventMod && (
            <button
              onClick={togglePrivilegedViewMode}
              className="btn btn-secondary"
              style={{
                fontSize: '0.75rem',
                padding: '0.35rem 0.65rem',
                borderColor:
                  privilegedViewMode === 'god_view' ? 'var(--accent-primary)' : 'var(--border-subtle)',
                backgroundColor:
                  privilegedViewMode === 'god_view' ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
              }}
              title={
                privilegedViewMode === 'god_view'
                  ? 'God View Active (All tiles & teams visible)'
                  : 'Playing Competitor View Active (Fair-play visibility)'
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

          {/* Connection Status Pill */}
          <div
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

          {/* Dev Persona Switcher Button (DEV ONLY) */}
          {import.meta.env.DEV && (
            <button
              onClick={() => setIsMockModalOpen(true)}
              className="btn btn-secondary"
              style={{
                fontSize: '0.75rem',
                padding: '0.35rem 0.65rem',
                borderColor: isMockAuth ? '#f59e0b' : 'var(--border-subtle)',
                backgroundColor: isMockAuth ? 'rgba(245, 158, 11, 0.12)' : 'transparent',
              }}
              title="Switch Emulator Auth Persona"
            >
              <Sparkles size={14} color={isMockAuth ? '#f59e0b' : 'var(--text-muted)'} />
              <span style={{ color: isMockAuth ? '#f59e0b' : 'var(--text-secondary)' }}>
                {isMockAuth && mockPersonaKey
                  ? DEV_PERSONAS[mockPersonaKey]?.badge || 'Dev User'
                  : 'Dev Persona'}
              </span>
            </button>
          )}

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
              <button
                type="button"
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  padding: '0.25rem 0.55rem',
                  borderRadius: 'var(--radius-sm)',
                  cursor: 'pointer',
                  backgroundColor: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid var(--border-subtle)',
                  textAlign: 'left',
                }}
              >
                {userProfile.avatarUrl ? (
                  <img
                    src={userProfile.avatarUrl}
                    alt={userProfile.displayName}
                    style={{ width: '26px', height: '26px', borderRadius: '50%', objectFit: 'cover' }}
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
                    {roleBadgeLabel}
                  </span>
                </div>
              </button>

              {isProfileMenuOpen && (
                <div
                  className="glass-panel"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    width: '230px',
                    padding: '0.5rem',
                    borderRadius: 'var(--radius-md)',
                    boxShadow: 'var(--shadow-lg)',
                    border: '1px solid var(--border-subtle)',
                    zIndex: 1001,
                  }}
                  onMouseLeave={() => setIsProfileMenuOpen(false)}
                >
                  <div
                    style={{
                      padding: '0.5rem',
                      borderBottom: '1px solid var(--border-subtle)',
                      marginBottom: '0.35rem',
                    }}
                  >
                    <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                      {userProfile.displayName}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      Discord ID: {userProfile.discordId}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={openNameModal}
                    className="btn btn-ghost"
                    style={{
                      width: '100%',
                      justifyContent: 'flex-start',
                      fontSize: '0.8rem',
                      padding: '0.45rem 0.65rem',
                    }}
                  >
                    <Edit3 size={14} />
                    <span>Display Name Settings</span>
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
              <span>Login with Discord</span>
            </button>
          )}
        </div>
      </header>

      {import.meta.env.DEV && (
        <MockUserSwitcher isOpen={isMockModalOpen} onClose={() => setIsMockModalOpen(false)} />
      )}

      {/* User Display Name Hierarchy & Override Modal */}
      {userProfile && (
        <ModalDialog
          isOpen={isNameModalOpen}
          onClose={() => setIsNameModalOpen(false)}
          maxWidth="500px"
          title="Display Name & Hierarchy"
          subtitle="Site-wide name resolution across all events."
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div
              style={{
                padding: '0.85rem',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.82rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Effective Name:</span>
                <strong>
                  {userProfile.displayName} ({nameInfo?.source.replace('_', ' ')})
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>4. Admin Override:</span>
                <span>{userProfile.adminDisplayNameOverride || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>3. User Override:</span>
                <span>{userProfile.userDisplayNameOverride || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>2. Discord Name:</span>
                <span>
                  {userProfile.discordGuildNickname ||
                    userProfile.discordDisplayName ||
                    userProfile.discordUsername ||
                    '—'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>1. Pre-Join Name:</span>
                <span>{userProfile.preJoinName || '—'}</span>
              </div>
            </div>

            {userProfile.isNameLocked ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '0.75rem',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: '#fbbf24',
                  fontSize: '0.85rem',
                }}
              >
                <Lock size={16} />
                <span>Your display name is locked by a Site Admin and cannot be changed.</span>
              </div>
            ) : (
              <form onSubmit={handleSaveNameOverride} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <label
                    htmlFor="user-name-override-input"
                    style={{
                      display: 'block',
                      fontSize: '0.82rem',
                      color: 'var(--text-secondary)',
                      marginBottom: '4px',
                    }}
                  >
                    Your Custom Display Name / RSN Override (Leave empty to revert to Discord)
                  </label>
                  <input
                    id="user-name-override-input"
                    type="text"
                    className="input"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="e.g. IronBwana"
                    autoFocus
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setIsNameModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={isSavingName}>
                    {isSavingName ? 'Saving...' : 'Save Name Override'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </ModalDialog>
      )}
    </>
  );
};
