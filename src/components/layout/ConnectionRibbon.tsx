import React from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { useConnectionStore } from '../../stores/connectionStore';

export const ConnectionRibbon: React.FC = () => {
  const isOnline = useConnectionStore((state) => state.isOnline);
  const isDbConnected = useConnectionStore((state) => state.isDbConnected);
  const isReconnecting = useConnectionStore((state) => state.isReconnecting);

  if (isOnline && isDbConnected && !isReconnecting) {
    return null;
  }

  return (
    <div
      style={{
        backgroundColor: '#78350f',
        color: '#fef3c7',
        borderBottom: '1px solid #b45309',
        padding: '8px 16px',
        fontSize: '0.85rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '8px',
        fontWeight: 500,
        zIndex: 1000,
      }}
    >
      {!isOnline || !isDbConnected ? (
        <>
          <WifiOff size={16} color="#fbbf24" style={{ flexShrink: 0 }} />
          <span style={{ textAlign: 'center' }}>
            <strong>Offline Mode:</strong> Viewing cached board. Live updates and evidence submissions are temporarily paused.
            {isOnline && !isDbConnected && (
              <>
                {' '}
                If you are online, an ad blocker or browser privacy shield may be blocking Firestore — this site has no ads, so allowlisting it fixes live sync.
              </>
            )}
          </span>
        </>
      ) : (
        <>
          <RefreshCw size={16} color="#fbbf24" className="animate-spin" />
          <span>Reconnecting to Firebase Firestore...</span>
        </>
      )}
    </div>
  );
};
