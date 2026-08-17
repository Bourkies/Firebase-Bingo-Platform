import React from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore, MOCK_PERSONAS, type MockPersonaKey } from '@/stores/authStore';
import { Database, RefreshCw, UserCheck, Sparkles, Check } from 'lucide-react';

export const SandboxPage: React.FC = () => {
  const addToast = useUIStore((state) => state.addToast);
  const currentMockKey = useAuthStore((state) => state.mockPersonaKey);
  const userProfile = useAuthStore((state) => state.userProfile);
  const isMockAuth = useAuthStore((state) => state.isMockAuth);
  const setMockPersona = useAuthStore((state) => state.setMockPersona);
  const privilegedViewMode = useAuthStore((state) => state.privilegedViewMode);
  const togglePrivilegedViewMode = useAuthStore((state) => state.togglePrivilegedViewMode);

  const handleSeedDatabase = () => {
    addToast({
      type: 'success',
      title: 'Database Seeder',
      message: 'Local mock test data generated successfully for emulator testing.',
    });
  };

  const handleSelectPersona = (key: MockPersonaKey) => {
    setMockPersona(key);
    const persona = MOCK_PERSONAS[key];
    addToast({
      type: 'success',
      title: 'Dev Persona Changed',
      message: `Active session persona switched to ${persona.label}.`,
    });
  };

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>Developer Sandbox & Tools</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Local emulator utilities, role spoofing, and 1-click test database generators.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
        {/* Mock Seeder Tool */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
            <div style={{ padding: '0.5rem', background: 'var(--accent-glow)', borderRadius: 'var(--radius-sm)' }}>
              <Database size={20} color="var(--accent-primary)" />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', margin: 0 }}>Emulator Test Data Seeder</h3>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Populate Firestore with sample board & teams</div>
            </div>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
            Creates a full mock event with 25 polygon tiles, 4 balanced teams, sample submissions, and audit logs.
          </p>
          <button onClick={handleSeedDatabase} className="btn btn-primary" style={{ width: '100%' }}>
            <RefreshCw size={16} />
            <span>Generate Mock Event Data</span>
          </button>
        </div>

        {/* Current Auth Session Card */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
            <div style={{ padding: '0.5rem', background: 'rgba(16, 185, 129, 0.15)', borderRadius: 'var(--radius-sm)' }}>
              <UserCheck size={20} color="var(--status-success)" />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', margin: 0 }}>Active Auth Session</h3>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Current simulated permissions & state</div>
            </div>
          </div>

          <div style={{ marginBottom: '1rem', fontSize: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>Status:</span>
              <span style={{ fontWeight: 600, color: isMockAuth ? '#f59e0b' : 'var(--text-primary)' }}>
                {isMockAuth ? 'Mock Persona Active' : userProfile ? 'Authenticated' : 'Spectator (Logged Out)'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>User:</span>
              <span>{userProfile?.displayName || 'Anonymous Spectator'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>Roles:</span>
              <span>{userProfile?.roles?.join(', ') || 'none'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>Assigned Team:</span>
              <span>{userProfile?.teamId || 'none'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>View Mode:</span>
              <span style={{ textTransform: 'capitalize' }}>{privilegedViewMode.replace('_', ' ')}</span>
            </div>
          </div>

          {userProfile && (
            <button
              onClick={togglePrivilegedViewMode}
              className="btn btn-secondary"
              style={{ width: '100%', fontSize: '0.8rem' }}
            >
              Toggle Fair-Play Mode (Current: {privilegedViewMode})
            </button>
          )}
        </div>
      </div>

      {/* Role & Persona Switcher Grid */}
      <div style={{ marginTop: '1.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <Sparkles size={18} color="var(--accent-primary)" />
          <h3 style={{ fontSize: '1.15rem', margin: 0 }}>Instant Persona Switcher</h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.85rem' }}>
          {(Object.keys(MOCK_PERSONAS) as MockPersonaKey[]).map((key) => {
            const persona = MOCK_PERSONAS[key];
            const isSelected = (currentMockKey === key) || (key === 'spectator' && !currentMockKey);

            return (
              <div
                key={key}
                onClick={() => handleSelectPersona(key)}
                className="glass-card"
                style={{
                  padding: '1rem',
                  borderRadius: 'var(--radius-md)',
                  cursor: 'pointer',
                  border: isSelected ? '1.5px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
                  background: isSelected ? 'rgba(99, 102, 241, 0.12)' : 'rgba(255, 255, 255, 0.02)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.2rem' }}>
                    <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{persona.label}</span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{persona.roleSummary}</div>
                </div>
                {isSelected && <Check size={18} color="var(--accent-primary)" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
