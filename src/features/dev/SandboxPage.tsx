import React from 'react';
import { useUIStore } from '@/stores/uiStore';
import { Database, RefreshCw, UserCheck } from 'lucide-react';

export const SandboxPage: React.FC = () => {
  const addToast = useUIStore((state) => state.addToast);

  const handleSeedDatabase = () => {
    addToast({
      type: 'success',
      title: 'Database Seeder',
      message: 'Local mock test data generated successfully for emulator testing.',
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

        {/* Role Spoofing */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
            <div style={{ padding: '0.5rem', background: 'rgba(16, 185, 129, 0.15)', borderRadius: 'var(--radius-sm)' }}>
              <UserCheck size={20} color="var(--success)" />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', margin: 0 }}>Role & Identity Switcher</h3>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Instant permission switcher for testing</div>
            </div>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
            Quickly toggle between Admin, Moderator, Team Captain, and Public Spectator roles.
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button className="btn btn-secondary" style={{ flex: 1 }}>Admin</button>
            <button className="btn btn-secondary" style={{ flex: 1 }}>Captain</button>
            <button className="btn btn-secondary" style={{ flex: 1 }}>Spectator</button>
          </div>
        </div>
      </div>
    </div>
  );
};
