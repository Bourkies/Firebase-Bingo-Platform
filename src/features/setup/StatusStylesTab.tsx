import React, { useState } from 'react';
import { SvgTile } from '../../components/board/SvgTile';
import {
  CANONICAL_STYLE_STATUSES,
  type BoardEditorCommand,
} from '../../domain/boardEditor';
import { DEFAULT_STATUS_STYLES, normalizeShapeName } from '../../utils/styles';
import type {
  EventConfig,
  StatusStyleDefinition,
  TileProgressStatus,
  TileShape,
} from '../../types';

interface StatusStylesTabProps {
  config: EventConfig;
  isReadOnly: boolean;
  onDispatch: (command: BoardEditorCommand) => void;
  onShapeAppliedBoardWide: (shape: TileShape) => void;
}

export const StatusStylesTab: React.FC<StatusStylesTabProps> = ({
  config,
  isReadOnly,
  onDispatch,
  onShapeAppliedBoardWide,
}) => {
  const [activeStyleStatus, setActiveStyleStatus] = useState<TileProgressStatus>('verified');

  const currentStatusStyles = config.statusStyles || {};
  const activeStyleDef: StatusStyleDefinition =
    currentStatusStyles[activeStyleStatus] ||
    DEFAULT_STATUS_STYLES[activeStyleStatus] || {
      color: '#000000',
      opacity: 0.4,
      borderColor: 'transparent',
      borderWidth: 0,
      hoverBorderColor: '#00b8d4',
      hoverBorderWidth: 4,
      stampImageUrl: null,
      stampScale: 1,
      stampRotation: 0,
      stampPosition: 'center',
      useStampByDefault: false,
    };

  const updateStyle = (updates: Partial<StatusStyleDefinition>) => {
    onDispatch({
      type: 'update_status_style',
      status: activeStyleStatus,
      updates,
    });
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Level 1: Global Tile Status Styles</h2>

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {CANONICAL_STYLE_STATUSES.map((st) => (
          <button
            key={st}
            type="button"
            className={`btn ${activeStyleStatus === st ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '4px 10px', fontSize: '0.76rem', textTransform: 'capitalize' }}
            onClick={() => setActiveStyleStatus(st)}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          padding: '1.25rem',
          background: 'radial-gradient(ellipse at center, #1e293b 0%, #0f172a 100%)',
          borderRadius: '10px',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <svg width="220" height="180" viewBox="0 0 260 220" style={{ overflow: 'visible' }}>
          <SvgTile
            tile={{
              id: '00001',
              docId: '00001',
              name: 'Sample Tile',
              description: '',
              points: 10,
              shape: normalizeShapeName(activeStyleDef.shape, 'rectangle'),
              polygonPoints: [],
              bounds: { x: 0, y: 0, width: 260, height: 220 },
              rotation: 0,
              prerequisites: [],
              overrides: null,
              iconUrl: null,
              wikiUrl: null,
              tier: 'hard',
              category: 'pvm',
              isCensored: false,
              customStyles: null,
            }}
            status={activeStyleStatus}
            eventConfig={config}
            labelDisplayMode="name"
          />
        </svg>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div>
          <span style={{ fontSize: '0.76rem', display: 'block', marginBottom: '4px' }}>
            Status Default Shape
          </span>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <select
              className="input"
              style={{ flex: 1, minWidth: '130px' }}
              disabled={isReadOnly}
              value={normalizeShapeName(activeStyleDef.shape, 'rectangle')}
              onChange={(e) => updateStyle({ shape: e.target.value as TileShape })}
            >
              <option value="rectangle">Rectangle</option>
              <option value="hexagon">Hexagon</option>
              <option value="triangle">Triangle (Up)</option>
              <option value="triangle-down">Triangle (Down)</option>
              <option value="diamond">Diamond</option>
              <option value="circle">Circle / Ellipse</option>
            </select>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: '0.74rem', padding: '0.4rem 0.65rem' }}
              disabled={isReadOnly}
              onClick={() => {
                const shape = normalizeShapeName(activeStyleDef.shape, 'rectangle');
                onDispatch({ type: 'apply_shape_to_all', shape });
                onShapeAppliedBoardWide(shape);
              }}
              title="Set all 6 status styles and every tile on the board to this shape"
            >
              Apply to All Tiles
            </button>
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
            <span>Fill Color & Opacity</span>
            <strong>{Math.round((activeStyleDef.opacity ?? 0.4) * 100)}%</strong>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              type="color"
              disabled={isReadOnly}
              value={activeStyleDef.color || '#000000'}
              onChange={(e) => updateStyle({ color: e.target.value })}
            />
            <input
              type="range"
              disabled={isReadOnly}
              min={0}
              max={1}
              step={0.05}
              value={activeStyleDef.opacity ?? 0.4}
              onChange={(e) => updateStyle({ opacity: Number(e.target.value) })}
              style={{ flex: 1 }}
            />
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
            <span>Border Color & Width</span>
            <strong>{activeStyleDef.borderWidth ?? 0}px</strong>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              type="color"
              disabled={isReadOnly}
              value={
                activeStyleDef.borderColor === 'transparent'
                  ? '#ffffff'
                  : activeStyleDef.borderColor || '#ffffff'
              }
              onChange={(e) => updateStyle({ borderColor: e.target.value })}
            />
            <input
              type="range"
              disabled={isReadOnly}
              min={0}
              max={10}
              value={activeStyleDef.borderWidth ?? 0}
              onChange={(e) => updateStyle({ borderWidth: Number(e.target.value) })}
              style={{ flex: 1 }}
            />
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem' }}>
          <input
            type="checkbox"
            disabled={isReadOnly}
            checked={activeStyleDef.useStampByDefault ?? false}
            onChange={(e) => updateStyle({ useStampByDefault: e.target.checked })}
          />
          <span>Use Stamp Image</span>
        </label>

        {activeStyleDef.useStampByDefault && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <input
              type="text"
              className="input"
              disabled={isReadOnly}
              placeholder="Stamp URL"
              value={activeStyleDef.stampImageUrl || ''}
              onChange={(e) => updateStyle({ stampImageUrl: e.target.value || null })}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div>
                <span style={{ fontSize: '0.72rem' }}>Scale ({activeStyleDef.stampScale}x)</span>
                <input
                  type="range"
                  disabled={isReadOnly}
                  min={0.2}
                  max={2}
                  step={0.05}
                  value={activeStyleDef.stampScale ?? 1}
                  onChange={(e) => updateStyle({ stampScale: Number(e.target.value) })}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <span style={{ fontSize: '0.72rem' }}>Position</span>
                <select
                  className="input"
                  disabled={isReadOnly}
                  value={activeStyleDef.stampPosition || 'center'}
                  onChange={(e) => updateStyle({ stampPosition: e.target.value })}
                >
                  <option value="center">Center</option>
                  <option value="top-left">Top Left</option>
                  <option value="top-right">Top Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="bottom-right">Bottom Right</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
