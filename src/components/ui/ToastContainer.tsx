import React from 'react';
import { useUIStore } from '@/stores/uiStore';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const toasts = useUIStore((state) => state.toasts);
  const removeToast = useUIStore((state) => state.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '1.5rem',
        right: '1.5rem',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        maxWidth: '380px',
        width: '100%',
        pointerEvents: 'none',
      }}
    >
      {toasts.map((toast) => {
        const icons = {
          success: <CheckCircle2 size={18} color="var(--success)" />,
          warning: <AlertTriangle size={18} color="var(--warning)" />,
          error: <AlertCircle size={18} color="var(--danger)" />,
          info: <Info size={18} color="var(--accent-primary)" />,
        };

        const borderColors = {
          success: 'var(--success)',
          warning: 'var(--warning)',
          error: 'var(--danger)',
          info: 'var(--accent-primary)',
        };

        return (
          <div
            key={toast.id}
            className="glass-panel"
            style={{
              padding: '0.85rem 1rem',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.75rem',
              boxShadow: 'var(--shadow-lg)',
              borderLeft: `4px solid ${borderColors[toast.type]}`,
              pointerEvents: 'auto',
              animation: 'fadeIn 0.2s ease-out',
            }}
          >
            <div style={{ marginTop: '2px', flexShrink: 0 }}>{icons[toast.type]}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              {toast.title && (
                <div style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: '0.2rem' }}>
                  {toast.title}
                </div>
              )}
              <div style={{ fontSize: '0.825rem', color: 'var(--text-secondary)' }}>
                {toast.message}
              </div>
            </div>
            <button
              onClick={() => removeToast(toast.id)}
              className="btn btn-ghost btn-icon"
              style={{ padding: '0.2rem', margin: '-0.2rem -0.2rem 0 0' }}
              aria-label="Close notification"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
