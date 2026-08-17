import React from 'react';
import { useAuthStore, MOCK_PERSONAS, type MockPersonaKey } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';
import { X, Check, ShieldAlert, UserCheck, Sparkles } from 'lucide-react';

interface MockUserSwitcherProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MockUserSwitcher: React.FC<MockUserSwitcherProps> = ({ isOpen, onClose }) => {
  const currentMockKey = useAuthStore((state) => state.mockPersonaKey);
  const setMockPersona = useAuthStore((state) => state.setMockPersona);
  const addToast = useUIStore((state) => state.addToast);

  if (!isOpen) return null;

  const handleSelect = (key: MockPersonaKey) => {
    setMockPersona(key);
    const persona = MOCK_PERSONAS[key];
    addToast({
      type: 'success',
      title: 'Dev Persona Switched',
      message: `Active persona set to ${persona.label}.`,
      duration: 3000,
    });
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(6px)',
        zIndex: 2000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '560px',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '1.75rem',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--shadow-glow)',
          border: '1px solid var(--border-subtle)',
          position: 'relative',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--accent-gradient)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
              }}
            >
              <Sparkles size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>
                Dev Mock Persona Switcher
              </h3>
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Test permissions & views instantly without real Discord OAuth credentials
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="btn btn-ghost btn-icon"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        {/* Warning / Offline Banner */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.25)',
            color: '#f59e0b',
            fontSize: '0.8rem',
            marginBottom: '1.25rem',
          }}
        >
          <ShieldAlert size={18} style={{ flexShrink: 0 }} />
          <span>
            Mock personas operate entirely locally and are stored in your browser session.
          </span>
        </div>

        {/* Persona Options Grid */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {(Object.keys(MOCK_PERSONAS) as MockPersonaKey[]).map((key) => {
            const persona = MOCK_PERSONAS[key];
            const isSelected = (currentMockKey === key) || (key === 'spectator' && !currentMockKey);

            return (
              <div
                key={key}
                onClick={() => handleSelect(key)}
                className="glass-card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  cursor: 'pointer',
                  border: isSelected
                    ? '1.5px solid var(--accent-primary)'
                    : '1px solid var(--border-subtle)',
                  background: isSelected
                    ? 'rgba(99, 102, 241, 0.12)'
                    : 'rgba(255, 255, 255, 0.03)',
                  transition: 'all var(--transition-normal)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                  {persona.profile?.avatarUrl ? (
                    <img
                      src={persona.profile.avatarUrl}
                      alt={persona.label}
                      style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '50%',
                        border: '2px solid var(--border-subtle)',
                        objectFit: 'cover',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--bg-card-hover)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <UserCheck size={20} />
                    </div>
                  )}

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                        {persona.label}
                      </span>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          padding: '0.15rem 0.45rem',
                          borderRadius: 'var(--radius-full)',
                          backgroundColor: 'rgba(255, 255, 255, 0.08)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {persona.badge}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                      {persona.roleSummary}
                    </div>
                  </div>
                </div>

                <div>
                  {isSelected ? (
                    <div
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--accent-primary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#fff',
                      }}
                    >
                      <Check size={15} />
                    </div>
                  ) : (
                    <button
                      className="btn btn-ghost"
                      style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelect(key);
                      }}
                    >
                      Switch
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
          <button onClick={onClose} className="btn btn-secondary">
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
