import React from 'react';
import { Trophy, Medal, Award, Activity } from 'lucide-react';

export const ScoreboardPage: React.FC = () => {
  return (
    <div style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>Event Leaderboard</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Live team standings, tie-breaker statistics, and verified completions.
        </p>
      </div>

      {/* Top 3 Podium Cards Placeholder */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '1rem',
          marginBottom: '2rem',
        }}
      >
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.75rem', background: 'rgba(245, 158, 11, 0.15)', borderRadius: 'var(--radius-md)' }}>
            <Trophy size={24} color="#f59e0b" />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>1st Place</div>
            <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>Team Saradomin</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--accent-primary)', fontWeight: 600 }}>450 pts (18 tiles)</div>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.75rem', background: 'rgba(148, 163, 184, 0.15)', borderRadius: 'var(--radius-md)' }}>
            <Medal size={24} color="#94a3b8" />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>2nd Place</div>
            <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>Team Zamorak</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--accent-primary)', fontWeight: 600 }}>380 pts (15 tiles)</div>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.75rem', background: 'rgba(217, 119, 6, 0.15)', borderRadius: 'var(--radius-md)' }}>
            <Award size={24} color="#d97706" />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>3rd Place</div>
            <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>Team Guthix</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--accent-primary)', fontWeight: 600 }}>310 pts (12 tiles)</div>
          </div>
        </div>
      </div>

      {/* Leaderboard Table Placeholder */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Activity size={18} color="var(--accent-primary)" />
          <span style={{ fontWeight: 600 }}>Live Team Standings</span>
        </div>
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          Leaderboard query and tie-breaker sorting will connect in Phase 5.
        </div>
      </div>
    </div>
  );
};
