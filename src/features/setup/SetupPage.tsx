import React from 'react';
import { Palette, Plus, UploadCloud } from 'lucide-react';

export const SetupPage: React.FC = () => {
  return (
    <div style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>Visual Board Designer & Setup</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Configure event rules, design polygon board layouts, and set prerequisites.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn btn-secondary">
            <UploadCloud size={16} />
            <span>Import JSON</span>
          </button>
          <button className="btn btn-primary">
            <Plus size={16} />
            <span>Add New Tile</span>
          </button>
        </div>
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
            color: 'var(--accent-primary)',
          }}
        >
          <Palette size={28} />
        </div>
        <h3 style={{ fontSize: '1.15rem', marginBottom: '0.5rem' }}>Visual Tile Placer & Config Editor</h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', maxWidth: '480px', margin: '0 auto' }}>
          Interactive polygon tile coordinate placement, prerequisite graph linking, and event metadata settings will be built in Phase 5.
        </p>
      </div>
    </div>
  );
};
