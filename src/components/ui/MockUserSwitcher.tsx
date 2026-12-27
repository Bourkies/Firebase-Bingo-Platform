import React, { useEffect, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import {
  DEV_PERSONAS,
  buildDevPersonaSignInPayload,
  findDevPersonaByUid,
  type MockPersonaKey,
} from '@/dev/personas';
import { useEventStore } from '@/stores/eventStore';
import { useTeamStore } from '@/stores/teamStore';
import { useUIStore } from '@/stores/uiStore';
import { useUsersStore } from '@/stores/usersStore';
import { ModalDialog } from '@/components/ui/ModalDialog';
import type { EventRole, UserProfile } from '@/types/user';
import { Check, ShieldAlert, Sparkles, UserPlus, LogIn } from 'lucide-react';

interface MockUserSwitcherProps {
  isOpen: boolean;
  onClose: () => void;
}

const randomSnowflake = () =>
  `10${Math.floor(1000000000000000 + Math.random() * 8999999999999999)}`;

export const MockUserSwitcher: React.FC<MockUserSwitcherProps> = ({ isOpen, onClose }) => {
  const currentMockKey = useAuthStore((state) => state.mockPersonaKey);
  const activeProfile = useAuthStore((state) => state.userProfile);
  const signInAsDevUser = useAuthStore((state) => state.signInAsDevUser);
  const logout = useAuthStore((state) => state.logout);
  const eventId = useEventStore((state) => state.eventId);
  const teams = useTeamStore((state) => state.teams);
  const addToast = useUIStore((state) => state.addToast);

  const cachedUsers = useUsersStore((s) => s.users);
  const ensureUsersLoaded = useUsersStore((s) => s.ensureUsersLoaded);
  const dbUsers =
    isOpen && import.meta.env.DEV && activeProfile
      ? cachedUsers.filter((u) => !u.isLegacyAccount)
      : [];
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Create Custom Test Account
  const [customId, setCustomId] = useState(randomSnowflake);
  const [customName, setCustomName] = useState('');
  const [customSiteAdmin, setCustomSiteAdmin] = useState(false);
  const [customRole, setCustomRole] = useState<EventRole>('player');
  const [customTeam, setCustomTeam] = useState('');
  const [customCaptain, setCustomCaptain] = useState(false);

  useEffect(() => {
    if (!isOpen || !import.meta.env.DEV || !activeProfile) {
      return;
    }
    void ensureUsersLoaded().catch(() => {});
  }, [isOpen, activeProfile?.uid, ensureUsersLoaded]);

  if (!import.meta.env.DEV) return null;

  const handleSelectPreset = async (key: MockPersonaKey) => {
    setBusyUid(key);
    try {
      if (key === 'spectator') {
        await logout();
      } else {
        await signInAsDevUser(buildDevPersonaSignInPayload(key, eventId), key);
      }
      const persona = DEV_PERSONAS[key];
      addToast({
        type: 'success',
        title: 'Emulator Auth Switched',
        message: `Signed in as ${persona.label}.`,
        duration: 3000,
      });
      onClose();
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Emulator Sign-In Failed',
        message:
          err instanceof Error
            ? err.message
            : 'Ensure Firebase Emulators (Auth, Firestore, Functions) are running.',
      });
    } finally {
      setBusyUid(null);
    }
  };

  const handleSignInExistingUser = async (u: UserProfile, simulateDiscordLogin = true) => {
    setBusyUid(u.uid);
    try {
      await signInAsDevUser(
        {
          discordId: u.discordId,
          discordDisplayName:
            u.discordDisplayName ||
            (simulateDiscordLogin
              ? `${u.discordUsername || `Discord_${u.discordId.slice(-4)}`}_Live`
              : null),
          simulateDiscordLogin,
          eventId,
        },
        null
      );
      addToast({
        type: 'success',
        title: 'Signed Into Emulator User',
        message: `Active session: ${u.displayName} (${u.discordId})`,
      });
      onClose();
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Sign-In Failed',
        message: err instanceof Error ? err.message : 'Unable to sign in.',
      });
    } finally {
      setBusyUid(null);
    }
  };

  const handleCreateCustomAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customId.trim()) return;
    setBusyUid('custom');
    try {
      const profile = await signInAsDevUser(
        {
          discordId: customId.trim(),
          discordDisplayName: customName.trim() || `Tester_${customId.slice(-4)}`,
          discordUsername: (customName.trim() || `tester_${customId.slice(-4)}`).toLowerCase(),
          isSiteAdmin: customSiteAdmin,
          simulateDiscordLogin: true,
          eventId,
          eventRole: customRole,
          teamId: customTeam || null,
          isCaptain: Boolean(customTeam && customCaptain),
          forceUpdateMember: true,
        },
        null
      );
      addToast({
        type: 'success',
        title: 'Custom Test Account Created',
        message: `Signed in as ${profile.displayName}.`,
      });
      setCustomId(randomSnowflake());
      setCustomName('');
      onClose();
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Create Failed',
        message: err instanceof Error ? err.message : 'Unable to create test account.',
      });
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="660px"
      title={
        <>
          <Sparkles size={20} color="var(--accent-primary)" />
          <span>Dev Emulator Persona Switcher</span>
        </>
      }
      subtitle="Signs into the real Firebase Auth Emulator via devSignInAsPersona (excluded from production builds)."
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            padding: '0.65rem 0.9rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.25)',
            color: '#fbbf24',
            fontSize: '0.8rem',
          }}
        >
          <ShieldAlert size={16} style={{ flexShrink: 0 }} />
          <span>
            Real Firestore Security Rules are enforced! Switching personas signs in a real Firebase Auth token for that Discord ID.
          </span>
        </div>

        {/* Preset Personas */}
        <div>
          <h2 style={{ fontSize: '0.92rem', marginBottom: '0.5rem' }}>Preset Personas</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {(Object.keys(DEV_PERSONAS) as MockPersonaKey[]).map((key) => {
              const persona = DEV_PERSONAS[key];
              const isSelected =
                (key === 'spectator' && !activeProfile) ||
                (persona.profile && activeProfile?.uid === persona.profile.uid) ||
                currentMockKey === key;

              return (
                <button
                  key={key}
                  type="button"
                  disabled={Boolean(busyUid)}
                  onClick={() => handleSelectPreset(key)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.65rem 0.9rem',
                    borderRadius: 'var(--radius-sm)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    border: isSelected
                      ? '1.5px solid var(--accent-primary)'
                      : '1px solid var(--border-subtle)',
                    background: isSelected
                      ? 'rgba(0, 210, 255, 0.12)'
                      : 'var(--bg-surface-elevated)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                      {persona.badge} — {persona.label}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {persona.roleSummary}
                    </div>
                  </div>
                  {isSelected && <Check size={16} color="var(--accent-primary)" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Existing Emulator DB Users (including Pre-Registered Users) */}
        {dbUsers.length > 0 && (
          <div>
            <h2 style={{ fontSize: '0.92rem', marginBottom: '0.5rem' }}>
              Emulator Firestore Users ({dbUsers.length})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto' }}>
              {dbUsers.map((u) => (
                <div
                  key={u.uid}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 10px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--bg-surface-elevated)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '0.8rem',
                  }}
                >
                  <div>
                    <strong>{u.displayName}</strong>{' '}
                    <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.72rem' }}>
                      ({u.discordId})
                    </span>{' '}
                    {!u.hasLoggedIn && <span className="badge badge-partially-complete">Pre-Join</span>}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                    disabled={Boolean(busyUid)}
                    onClick={() => handleSignInExistingUser(u, true)}
                  >
                    <LogIn size={13} />
                    <span>{u.hasLoggedIn ? 'Sign In' : 'Simulate 1st Login'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Create Custom Test Account */}
        <form
          onSubmit={handleCreateCustomAccount}
          style={{
            padding: '0.85rem',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <strong style={{ fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <UserPlus size={15} color="var(--accent-primary)" />
            <span>Create & Sign In Custom Test Account</span>
          </strong>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <input
              type="text"
              className="input"
              placeholder="Discord Snowflake"
              value={customId}
              onChange={(e) => setCustomId(e.target.value)}
            />
            <input
              type="text"
              className="input"
              placeholder="Display Name"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
            />
            <select
              className="input"
              value={customRole}
              onChange={(e) => setCustomRole(e.target.value as EventRole)}
            >
              <option value="player">Event Role: Player</option>
              <option value="event_mod">Event Role: Mod</option>
              <option value="event_admin">Event Role: Admin</option>
            </select>
            <select
              className="input"
              value={customTeam}
              onChange={(e) => setCustomTeam(e.target.value)}
            >
              <option value="">Team: Unassigned</option>
              {Object.values(teams).map((t) => (
                <option key={t.id} value={t.id}>
                  Team: {t.name}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', gap: '12px', fontSize: '0.8rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <input
                  type="checkbox"
                  checked={customSiteAdmin}
                  onChange={(e) => setCustomSiteAdmin(e.target.checked)}
                />
                <span>Site Admin</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <input
                  type="checkbox"
                  checked={customCaptain}
                  disabled={!customTeam}
                  onChange={(e) => setCustomCaptain(e.target.checked)}
                />
                <span>Team Captain</span>
              </label>
            </div>
            <button type="submit" className="btn btn-primary" disabled={Boolean(busyUid)}>
              <UserPlus size={14} />
              <span>Create & Sign In</span>
            </button>
          </div>
        </form>
      </div>
    </ModalDialog>
  );
};

export const DevPersonaControl: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const isMockAuth = useAuthStore((state) => state.isMockAuth);
  const mockPersonaKey = useAuthStore((state) => state.mockPersonaKey);
  const activeProfile = useAuthStore((state) => state.userProfile);

  if (!import.meta.env.DEV) return null;

  const matchedPersona =
    (mockPersonaKey && mockPersonaKey in DEV_PERSONAS
      ? DEV_PERSONAS[mockPersonaKey as MockPersonaKey]
      : null) ?? findDevPersonaByUid(activeProfile?.uid);

  const label = matchedPersona ? matchedPersona.badge : isMockAuth ? 'Dev User' : 'Dev Persona';
  const isHighlighted = isMockAuth || Boolean(matchedPersona);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="btn btn-secondary"
        style={{
          fontSize: '0.75rem',
          padding: '0.35rem 0.65rem',
          borderColor: isHighlighted ? '#f59e0b' : 'var(--border-subtle)',
          backgroundColor: isHighlighted ? 'rgba(245, 158, 11, 0.12)' : 'transparent',
        }}
        title="Switch Emulator Auth Persona"
      >
        <Sparkles size={14} color={isHighlighted ? '#f59e0b' : 'var(--text-muted)'} />
        <span style={{ color: isHighlighted ? '#f59e0b' : 'var(--text-secondary)' }}>
          {label}
        </span>
      </button>
      <MockUserSwitcher isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
};
