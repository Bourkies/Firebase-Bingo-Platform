import React, { useEffect, useId, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import type { ResetCleanupMode } from '../../domain/progressReset';

export interface TypedConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description: React.ReactNode;
  expectedText: string;
  expectedLabel: string;
  confirmButtonLabel: string;
  showCleanupModeToggle?: boolean;
  hardDeleteDeletesAdjustments?: boolean;
  isBusy?: boolean;
  errorMessage?: string | null;
  onConfirm: (mode: ResetCleanupMode) => void | Promise<void>;
}

/**
 * High-friction confirmation dialog requiring the admin to type an exact identifier/name
 * before enabling destructive actions. Optionally toggles between Archive/Revoke (default)
 * and permanent Hard Delete.
 */
export const TypedConfirmModal: React.FC<TypedConfirmModalProps> = ({
  isOpen,
  onClose,
  title,
  description,
  expectedText,
  expectedLabel,
  confirmButtonLabel,
  showCleanupModeToggle = false,
  hardDeleteDeletesAdjustments = false,
  isBusy = false,
  errorMessage = null,
  onConfirm,
}) => {
  const [typedText, setTypedText] = useState('');
  const [cleanupMode, setCleanupMode] = useState<ResetCleanupMode>('archive');
  const inputId = useId();

  useEffect(() => {
    if (isOpen) {
      setTypedText('');
      setCleanupMode('archive');
    }
  }, [isOpen, expectedText]);

  const isMatch =
    expectedText.trim().length > 0 && typedText.trim() === expectedText.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMatch || isBusy) return;
    await onConfirm(cleanupMode);
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={() => {
        if (!isBusy) onClose();
      }}
      dismissible={!isBusy}
      maxWidth="520px"
      title={
        <>
          <AlertTriangle size={20} color="var(--danger)" />
          <span>{title}</span>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          {description}
        </div>

        {showCleanupModeToggle && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                cursor: isBusy ? 'not-allowed' : 'pointer',
              }}
            >
              <input
                type="checkbox"
                disabled={isBusy}
                checked={cleanupMode === 'hard_delete'}
                onChange={(e) =>
                  setCleanupMode(e.target.checked ? 'hard_delete' : 'archive')
                }
                style={{ marginTop: '3px', width: '16px', height: '16px', flexShrink: 0 }}
              />
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Permanently delete test records instead of archiving
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {cleanupMode === 'hard_delete'
                    ? hardDeleteDeletesAdjustments
                      ? 'Submissions and score adjustments will be permanently deleted from Firestore (cannot be undone).'
                      : 'Submissions will be permanently deleted. Score adjustments on Active events are revoked (not deleted) to preserve live audit records.'
                    : 'Default (safest): submissions are archived (viewable via Review Queue → Show Archived) and score adjustments are revoked.'}
                </div>
              </div>
            </label>
          </div>
        )}

        <div>
          <label
            htmlFor={inputId}
            style={{ display: 'block', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '6px' }}
          >
            Type {expectedLabel}{' '}
            <code
              style={{
                padding: '2px 6px',
                borderRadius: '4px',
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
                fontWeight: 700,
              }}
            >
              {expectedText}
            </code>{' '}
            to confirm:
          </label>
          <input
            id={inputId}
            type="text"
            className="input"
            autoComplete="off"
            disabled={isBusy}
            placeholder={expectedText}
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
          />
        </div>

        {errorMessage && (
          <div
            role="alert"
            style={{
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              color: 'var(--danger)',
              fontSize: '0.8rem',
            }}
          >
            {errorMessage}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isBusy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-danger"
            disabled={!isMatch || isBusy}
          >
            {isBusy && <Loader2 size={15} className="spin-icon" />}
            <span>{isBusy ? 'Processing...' : confirmButtonLabel}</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};
