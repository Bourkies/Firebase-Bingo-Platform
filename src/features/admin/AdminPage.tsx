import React from 'react';
import { CheckCircle2, XCircle, ExternalLink, Clock } from 'lucide-react';

export const AdminPage: React.FC = () => {
  return (
    <div style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>Submission Moderation Queue</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Review external evidence links, verify tile requirements, and approve points.
          </p>
        </div>
        <span className="badge badge-submitted">3 Pending</span>
      </div>

      {/* Mock Review Queue Item */}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <span style={{ fontWeight: 700, fontSize: '1.1rem' }}>Corporeal Beast Sigil Drop</span>
              <span className="badge badge-submitted">Pending Review</span>
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Submitted by <strong>Bourkie#0001</strong> for <strong>Team Saradomin</strong>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
            <Clock size={14} />
            <span>5 mins ago</span>
          </div>
        </div>

        <div
          style={{
            padding: '0.75rem 1rem',
            background: 'var(--bg-surface-elevated)',
            borderRadius: 'var(--radius-sm)',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Evidence: <a href="https://imgur.com/example" target="_blank" rel="noreferrer" style={{ color: 'var(--accent-primary)' }}>https://imgur.com/example</a>
          </span>
          <ExternalLink size={14} color="var(--accent-primary)" />
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
          <button className="btn btn-danger">
            <XCircle size={16} />
            <span>Reject</span>
          </button>
          <button className="btn btn-primary">
            <CheckCircle2 size={16} />
            <span>Approve Submission</span>
          </button>
        </div>
      </div>
    </div>
  );
};
