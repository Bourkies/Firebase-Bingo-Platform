import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalAccentColors {
  primary: string;
  secondary: string;
  isSolid?: boolean;
}

interface ModalDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  leadingVisual?: React.ReactNode;
  maxWidth?: string;
  dismissible?: boolean;
  showCloseButton?: boolean;
  accentColors?: ModalAccentColors | null;
  children: React.ReactNode;
}

/**
 * Accessible Top-Layer Modal using the native HTML <dialog> element (showModal()).
 * Automatically renders in the browser Top Layer above sticky headers/navbars,
 * traps focus, returns focus on close, and supports Esc / light-dismiss fallback.
 */
export const ModalDialog: React.FC<ModalDialogProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  leadingVisual,
  maxWidth = '640px',
  dismissible = true,
  showCloseButton = true,
  accentColors = null,
  children,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      if (!dismissible) {
        e.preventDefault();
        return;
      }
      onClose();
    };

    const handleClose = () => {
      dialog.returnValue = '';
      if (isOpen) {
        onClose();
      }
    };

    // Light-dismiss fallback for browsers without native <dialog closedby="any">
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutsideRef.current = dismissible && isOutside(e);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (dismissible && pressedOutsideRef.current && isOutside(e)) {
        pressedOutsideRef.current = false;
        dialog.close();
      }
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);

    const needsLightDismissFallback = !('closedBy' in HTMLDialogElement.prototype);
    if (needsLightDismissFallback) {
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
      if (needsLightDismissFallback) {
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [dismissible, isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: dismissible ? 'any' : 'none' } as Record<string, string>)}
      className="modal-dialog card rune-glow"
      style={{
        width: 'min(94vw, ' + maxWidth + ')',
        maxWidth,
        maxHeight: '90dvh',
        overflowY: 'auto',
        margin: 'auto',
        padding: '1.5rem',
        borderRadius: 'var(--radius-lg)',
        backgroundColor: 'var(--bg-surface)',
        color: 'var(--text-primary)',
        border: accentColors
          ? `1px solid color-mix(in srgb, ${accentColors.primary} 38%, var(--border-subtle))`
          : '1px solid var(--border-subtle)',
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.7)',
      }}
    >
      {accentColors && (
        <div
          aria-hidden="true"
          style={{
            height: '4px',
            margin: '-1.5rem -1.5rem 1.15rem -1.5rem',
            borderTopLeftRadius: 'var(--radius-lg)',
            borderTopRightRadius: 'var(--radius-lg)',
            background: accentColors.isSolid
              ? accentColors.primary
              : `linear-gradient(90deg, ${accentColors.primary} 0%, ${accentColors.primary} 50%, ${accentColors.secondary} 50%, ${accentColors.secondary} 100%)`,
          }}
        />
      )}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: leadingVisual ? 'center' : 'flex-start',
            gap: leadingVisual ? '0.85rem' : 0,
            minWidth: 0,
          }}
        >
          {leadingVisual}
          <div style={{ minWidth: 0 }}>
            <h1
              id={titleId}
              style={{
                margin: 0,
                fontSize: '1.25rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                flexWrap: 'wrap',
              }}
            >
              {title}
            </h1>
            {subtitle && (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                {subtitle}
              </div>
            )}
          </div>
        </div>
        {showCloseButton && dismissible && (
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onClose}
            aria-label="Close dialog"
            style={{ flexShrink: 0 }}
          >
            <X size={18} />
          </button>
        )}
      </div>

      {children}
    </dialog>
  );
};
