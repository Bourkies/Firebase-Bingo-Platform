import React from 'react';
import { LayoutGrid, ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';

export const BoardPage: React.FC = () => {
  return (
    <div style={{ padding: '1.5rem', maxWidth: '1400px', margin: '0 auto', width: '100%' }}>
      {/* Board Header Controls */}
      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <h2 style={{ fontSize: '1.25rem', margin: 0 }}>Active Event Board</h2>
            <span className="badge badge-unlocked">Live</span>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', margin: 0 }}>
            Interactive virtual canvas with SVG polygon tile rendering and live progress.
          </p>
        </div>

        {/* View Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button className="btn btn-secondary btn-icon" title="Zoom Out">
            <ZoomOut size={16} />
          </button>
          <button className="btn btn-secondary btn-icon" title="Zoom In">
            <ZoomIn size={16} />
          </button>
          <button className="btn btn-secondary btn-icon" title="Reset View">
            <Maximize2 size={16} />
          </button>
        </div>
      </div>

      {/* Virtual Canvas Placeholder */}
      <div
        className="card rune-glow"
        style={{
          minHeight: '520px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'radial-gradient(circle at center, var(--bg-surface-elevated) 0%, var(--bg-surface) 100%)',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            background: 'var(--accent-glow)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1rem',
            color: 'var(--accent-primary)',
          }}
        >
          <LayoutGrid size={32} />
        </div>
        <h3 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>SVG Polygon Canvas Ready</h3>
        <p style={{ maxWidth: '500px', color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
          Phase 2 scaffolding is complete. In Phase 5, the SVG Polygon Tile Engine (Rectangles, Triangles, Hexagons with crisp stroke borders) will render here.
        </p>

        {/* Sample Status Tokens Preview */}
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <span className="badge badge-locked">Locked</span>
          <span className="badge badge-unlocked">Unlocked</span>
          <span className="badge badge-submitted">Submitted</span>
          <span className="badge badge-partially-complete">Partially Done</span>
          <span className="badge badge-verified">Verified</span>
        </div>
      </div>
    </div>
  );
};
