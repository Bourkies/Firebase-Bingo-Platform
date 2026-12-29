import React from 'react';
import { getAppBuildInfo } from '../../utils/appVersion';
import { useConnectionStore } from '../../stores/connectionStore';

export const Footer: React.FC = () => {
  const buildInfo = getAppBuildInfo();
  const isOnline = useConnectionStore((state) => state.isOnline);
  const isDbConnected = useConnectionStore((state) => state.isDbConnected);
  const isConnected = isOnline && isDbConnected;

  const statusLabel = isConnected ? 'Connected' : 'Disconnected';
  const dotColor = isConnected
    ? 'var(--status-verified-border)'
    : 'var(--status-rejected-border)';

  return (
    <footer
      style={{
        marginTop: 'auto',
        padding: '1.5rem',
        borderTop: '1px solid var(--border-subtle)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.5rem 1rem',
        fontSize: '0.8rem',
        color: 'var(--text-muted)',
      }}
    >
      <div
        title={`${statusLabel} • ${buildInfo.tooltip}`}
        style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-block',
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: dotColor,
            boxShadow: `0 0 6px ${dotColor}`,
            flexShrink: 0,
          }}
        />
        <span>
          {statusLabel} · Firebase Bingo Platform v{buildInfo.version}
          {buildInfo.formattedDate ? ` · Updated ${buildInfo.formattedDate}` : ''}
        </span>
      </div>

      <div>
        <span>Built for Discord Communities &amp; RuneScape Events</span>
      </div>
    </footer>
  );
};
