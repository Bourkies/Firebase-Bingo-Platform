import React from 'react';
import { AlertTriangle, WifiOff, RefreshCw } from 'lucide-react';
import { useConnectionStore } from '../../stores/connectionStore';

export const ConnectionRibbon: React.FC = () => {
  const isOnline = useConnectionStore((state) => state.isOnline);
  const isDbConnected = useConnectionStore((state) => state.isDbConnected);
  const isReconnecting = useConnectionStore((state) => state.isReconnecting);
  const quotaError = useConnectionStore((state) => state.quotaError);
  const clearQuotaError = useConnectionStore((state) => state.clearQuotaError);

  const showConnectivityRibbon = !isOnline || !isDbConnected || isReconnecting;
  if (!quotaError && !showConnectivityRibbon) {
    return null;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', zIndex: 1000 }}>
      {quotaError && (
        <div
          role="alert"
          style={{
            backgroundColor: '#7f1d1d',
            color: '#fecaca',
            borderBottom: '1px solid #dc2626',
            padding: '8px 16px',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            fontWeight: 500,
            flexWrap: 'wrap',
          }}
        >
          <AlertTriangle size={16} color="#fca5a5" style={{ flexShrink: 0 }} />
          <span style={{ textAlign: 'center' }}>
            <strong>{quotaError.title}:</strong> {quotaError.message}
          </span>
          <button
            type="button"
            onClick={clearQuotaError}
            style={{
              backgroundColor: 'rgba(254, 202, 202, 0.14)',
              color: '#fecaca',
              border: '1px solid rgba(252, 165, 165, 0.5)',
              borderRadius: '6px',
              padding: '2px 10px',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {showConnectivityRibbon && (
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
      )}
    </div>
  );
};
