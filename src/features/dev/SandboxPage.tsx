import React, { useState } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import {
  DEV_PERSONAS,
  buildDevPersonaSignInPayload,
  type MockPersonaKey,
} from '@/dev/personas';
import {
  seedFullTestDatabase,
  seedMultiBoardRaceEvent,
} from '@/dev/seedFirestore';
import { DevQaChecklist } from '@/components/ui/DevQaChecklist';
import { useEventStore } from '@/stores/eventStore';
import { useTeamStore } from '@/stores/teamStore';
import { recalculateAllEventProgress } from '@/services/firestore/submission';
import { type EventRole } from '@/types/user';
import { Database, RefreshCw, UserCheck, Sparkles, Check, Calculator, UserPlus, Layers } from 'lucide-react';

export const SandboxPage: React.FC = () => {
  const addToast = useUIStore((state) => state.addToast);
  const currentMockKey = useAuthStore((state) => state.mockPersonaKey);
  const userProfile = useAuthStore((state) => state.userProfile);
  const userMemberships = useAuthStore((state) => state.userMemberships);
  const isMockAuth = useAuthStore((state) => state.isMockAuth);
  const signInAsDevUser = useAuthStore((state) => state.signInAsDevUser);
  const logout = useAuthStore((state) => state.logout);
  const privilegedViewMode = useAuthStore((state) => state.privilegedViewMode);
  const togglePrivilegedViewMode = useAuthStore((state) => state.togglePrivilegedViewMode);

  const eventId = useEventStore((state) => state.eventId);
  const eventMember = userProfile ? (userMemberships[eventId] ?? null) : null;
  const switchEvent = useEventStore((state) => state.switchEvent);
  const teams = useTeamStore((state) => state.teams);

  const [isSeeding, setIsSeeding] = useState(false);
  const [isSeedingRace, setIsSeedingRace] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);

  // Quick Custom Account
  const [newDiscordId, setNewDiscordId] = useState('100000000000000099');
  const [newName, setNewName] = useState('DevTester99');
  const [newSiteAdmin, setNewSiteAdmin] = useState(false);
  const [newRole, setNewRole] = useState<EventRole>('player');
  const [newTeamId, setNewTeamId] = useState('');

  if (!import.meta.env.DEV) {
    return null;
  }

  const handleSeedDatabase = async () => {
    setIsSeeding(true);
    try {
      const { seedEventId } = await seedFullTestDatabase({
        isCurrentUserSiteAdmin: Boolean(userProfile?.isSiteAdmin),
        signInAsDevUser,
      });
      switchEvent(seedEventId);

      addToast({
        type: 'success',
        title: 'Seed Complete!',
        message: 'Created Active 2026, Archived 2025, and Draft 2027 events with decoupled Site Admin & Event Admin roles.',
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Seeder Error',
        message:
          err instanceof Error
            ? err.message
            : 'Make sure Firebase Emulators (Auth, Firestore, Functions) are running.',
      });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleSeedMultiBoardRace = async () => {
    setIsSeedingRace(true);
    try {
      const { seedEventId } = await seedMultiBoardRaceEvent({
        isCurrentUserSiteAdmin: Boolean(userProfile?.isSiteAdmin),
        signInAsDevUser,
      });
      switchEvent(seedEventId);

      addToast({
        type: 'success',
        title: 'Multi-Board Race Seeded!',
        message:
          'Created Gielinor Expedition Race (3 spoiler-gated boards, auto-bonus, captain-only, Standings Only) using shared personas.',
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Multi-Board Seeder Error',
        message:
          err instanceof Error
            ? err.message
            : 'Make sure Firebase Emulators (Auth, Firestore, Functions) are running.',
      });
    } finally {
      setIsSeedingRace(false);
    }
  };

  const handleRecalculate = async () => {
    setIsRecalculating(true);
    try {
      await recalculateAllEventProgress(eventId);
      addToast({
        type: 'success',
        title: 'Recalculated',
        message: `Rebuilt all team progress for [${eventId}].`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Error',
        message: err instanceof Error ? err.message : 'Recalculation failed.',
      });
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const p = await signInAsDevUser(
        {
          discordId: newDiscordId.trim(),
          discordDisplayName: newName.trim() || `User_${newDiscordId.slice(-4)}`,
          isSiteAdmin: newSiteAdmin,
          simulateDiscordLogin: true,
          eventId,
          eventRole: newRole,
          teamId: newTeamId || null,
          forceUpdateMember: true,
        },
        null
      );
      addToast({ type: 'success', title: 'Account Ready', message: `Signed in as ${p.displayName}` });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Failed',
        message: err instanceof Error ? err.message : 'Account creation failed.',
      });
    }
  };

  const activeDisplayName = eventMember?.displayName || userProfile?.displayName || 'Anonymous';

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>Developer Sandbox & Emulator Tools</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
          Real Firebase Auth Emulator persona switching, 1-click Firestore seeder, and progress recalculation.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '1.25rem' }}>
        {/* Real Emulator Seeder */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ padding: '0.5rem', background: 'var(--accent-glow)', borderRadius: 'var(--radius-sm)' }}>
              <Database size={20} color="var(--accent-primary)" />
            </div>
            <div>
              <h2 style={{ fontSize: '1.05rem', margin: 0 }}>1-Click Emulator Seeder</h2>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Populates real Firestore & Auth Emulator data
              </div>
            </div>
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: 0 }}>
            <strong>Standard:</strong> <code>event_2026_test</code> (16 polygon tiles, 4 teams, public board + archived/draft events).{' '}
            <strong>Multi-Board Race:</strong> <code>event_expedition_race_test</code> (3 spoiler-gated boards, auto-bonus, captain-only, Standings Only). Both share the 8 personas below.
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: 'auto' }}>
            <button onClick={handleSeedDatabase} disabled={isSeeding || isSeedingRace} className="btn btn-primary" style={{ flex: 1 }}>
              <RefreshCw size={15} />
              <span>{isSeeding ? 'Seeding...' : 'Seed Standard Event'}</span>
            </button>
            <button onClick={handleSeedMultiBoardRace} disabled={isSeeding || isSeedingRace} className="btn btn-primary" style={{ flex: 1 }}>
              <Layers size={15} />
              <span>{isSeedingRace ? 'Seeding...' : 'Seed Multi-Board Race'}</span>
            </button>
            <button onClick={handleRecalculate} disabled={isRecalculating} className="btn btn-secondary">
              <Calculator size={15} />
              <span>Recalculate</span>
            </button>
          </div>
        </div>

        {/* Active Auth & Name Hierarchy Inspector */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.85rem' }}>
            <div style={{ padding: '0.5rem', background: 'rgba(16, 185, 129, 0.15)', borderRadius: 'var(--radius-sm)' }}>
              <UserCheck size={20} color="var(--success)" />
            </div>
            <div>
              <h2 style={{ fontSize: '1.05rem', margin: 0 }}>Active Auth Session</h2>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Real Firebase Auth Emulator state</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.84rem', marginBottom: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Mode:</span>
              <strong style={{ color: isMockAuth ? '#f59e0b' : 'var(--text-primary)' }}>
                {userProfile ? 'Firebase Auth Active' : 'Spectator (Signed Out)'}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Effective Name:</span>
              <span>
                {activeDisplayName}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Site Admin:</span>
              <span>{userProfile?.isSiteAdmin ? 'Yes' : 'No'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Event ({eventId}):</span>
              <span>
                {eventMember?.role || 'none'} • Team: {eventMember?.teamId || 'none'} {eventMember?.isCaptain ? '(Captain)' : ''}
              </span>
            </div>
          </div>

          {userProfile && (
            <button onClick={togglePrivilegedViewMode} className="btn btn-secondary" style={{ width: '100%', fontSize: '0.8rem' }}>
              Toggle View Mode (Current: {privilegedViewMode})
            </button>
          )}
        </div>

        {/* Quick Custom Dev Account Creator */}
        <form onSubmit={handleCreateCustom} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <UserPlus size={18} color="var(--accent-primary)" />
            <span>Create Test User</span>
          </h2>
          <input
            type="text"
            className="input"
            placeholder="Discord Snowflake"
            value={newDiscordId}
            onChange={(e) => setNewDiscordId(e.target.value)}
          />
          <input
            type="text"
            className="input"
            placeholder="Display Name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <select className="input" value={newRole} onChange={(e) => setNewRole(e.target.value as EventRole)}>
              <option value="player">Player</option>
              <option value="event_mod">Event Mod</option>
              <option value="event_admin">Event Admin</option>
            </select>
            <select className="input" value={newTeamId} onChange={(e) => setNewTeamId(e.target.value)}>
              <option value="">No Team</option>
              {Object.values(teams).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
            <input type="checkbox" checked={newSiteAdmin} onChange={(e) => setNewSiteAdmin(e.target.checked)} />
            <span>Grant Site Admin</span>
          </label>
          <button type="submit" className="btn btn-primary" style={{ marginTop: 'auto' }}>
            Create & Sign In
          </button>
        </form>
      </div>

      {/* Preset Personas Grid */}
      <div style={{ marginTop: '1.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <Sparkles size={18} color="var(--accent-primary)" />
          <h2 style={{ fontSize: '1.15rem', margin: 0 }}>Instant Emulator Persona Switcher</h2>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.85rem' }}>
          {(Object.keys(DEV_PERSONAS) as MockPersonaKey[]).map((key) => {
            const persona = DEV_PERSONAS[key];
            const isSelected =
              (key === 'spectator' && !userProfile) ||
              (persona.profile && userProfile?.uid === persona.profile.uid) ||
              currentMockKey === key;

            return (
              <button
                key={key}
                type="button"
                onClick={async () => {
                  try {
                    if (key === 'spectator') {
                      await logout();
                    } else {
                      await signInAsDevUser(buildDevPersonaSignInPayload(key, eventId), key);
                    }
                    addToast({
                      type: 'success',
                      title: 'Dev Persona Switched',
                      message: `Signed into emulator as ${persona.label}.`,
                    });
                  } catch (err: unknown) {
                    addToast({
                      type: 'error',
                      title: 'Sign-In Failed',
                      message: err instanceof Error ? err.message : 'Sign-in failed.',
                    });
                  }
                }}
                className="card"
                style={{
                  padding: '1rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                  border: isSelected ? '1.5px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
                  background: isSelected ? 'rgba(0, 210, 255, 0.1)' : 'var(--bg-surface)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.2rem' }}>{persona.label}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{persona.roleSummary}</div>
                </div>
                {isSelected && <Check size={18} color="var(--accent-primary)" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Local QA Smoke Test Checklist */}
      <div style={{ marginTop: '2rem' }} className="card">
        <DevQaChecklist mode="full" />
      </div>
    </div>
  );
};
