import React from 'react';
import { Users, UserPlus } from 'lucide-react';

export const CaptainPage: React.FC = () => {
  return (
    <div style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>Team Captain Hub</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Manage team rosters, assign Discord member tags, and monitor team submissions.
          </p>
        </div>
        <button className="btn btn-primary">
          <UserPlus size={16} />
          <span>Add Teammate</span>
        </button>
      </div>

      <div className="card" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            background: 'var(--bg-surface-elevated)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1rem',
            color: 'var(--text-secondary)',
          }}
        >
          <Users size={28} />
        </div>
        <h3 style={{ fontSize: '1.15rem', marginBottom: '0.5rem' }}>Captain Dashboard Ready</h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', maxWidth: '450px', margin: '0 auto' }}>
          Team member roster editing, Discord user search, and role assignment will be wired in Phase 5.
        </p>
      </div>
    </div>
  );
};
