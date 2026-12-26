import React from 'react';
import { AlertTriangle, CheckCircle2, Image as ImageIcon, Loader2, RefreshCw } from 'lucide-react';
import type { BoardImageStatus } from '../../components/board/VirtualCanvas';
import { inspectPostimgUrl } from '../../services/imageResolver';

export interface BoardImageStatusBarProps {
  url: string | null | undefined;
  imageStatus: BoardImageStatus;
  isResolving: boolean;
  notice: string | null;
  resolveError: string | null;
  isReadOnly: boolean;
  compact?: boolean;
  onMatchAspectRatio: (dims: { width: number; height: number }) => void;
  onRetryResolve?: () => void;
}

export const BoardImageStatusBar: React.FC<BoardImageStatusBarProps> = ({
  url,
  imageStatus,
  isResolving,
  notice,
  resolveError,
  isReadOnly,
  compact = false,
  onMatchAspectRatio,
  onRetryResolve,
}) => {
  const trimmedUrl = url?.trim() || '';
  if (!trimmedUrl && !isResolving) return null;

  const isPostimg = inspectPostimgUrl(trimmedUrl).isPostimg;
  const matchesCurrentUrl =
    imageStatus.state !== 'idle' && imageStatus.url === trimmedUrl;

  if (isResolving) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          marginTop: compact ? '4px' : '6px',
          padding: '4px 8px',
          borderRadius: '6px',
          backgroundColor: 'rgba(56, 189, 248, 0.12)',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          fontSize: compact ? '0.73rem' : '0.76rem',
          color: '#7dd3fc',
          fontWeight: 600,
        }}
      >
        <Loader2 size={12} className="spin-icon" />
        <span>Resolving full-resolution Postimg link...</span>
      </div>
    );
  }

  if (matchesCurrentUrl && imageStatus.state === 'error') {
    const message = resolveError || imageStatus.reason;
    return (
      <div
        role="alert"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          marginTop: compact ? '4px' : '6px',
          padding: '5px 8px',
          borderRadius: '6px',
          backgroundColor: 'rgba(245, 158, 11, 0.12)',
          border: '1px solid rgba(245, 158, 11, 0.38)',
          fontSize: compact ? '0.72rem' : '0.75rem',
          color: '#fbbf24',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
          <AlertTriangle size={13} style={{ flexShrink: 0 }} />
          <span>{message}</span>
        </span>
        {isPostimg && onRetryResolve && !isReadOnly && (
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '2px 7px', fontSize: '0.71rem', flexShrink: 0 }}
            onClick={onRetryResolve}
          >
            <RefreshCw size={11} />
            <span>Retry</span>
          </button>
        )}
      </div>
    );
  }

  if (matchesCurrentUrl && imageStatus.state === 'loaded') {
    return (
      <div style={{ marginTop: compact ? '4px' : '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            fontSize: compact ? '0.74rem' : '0.76rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>
            <ImageIcon size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            {compact ? '' : 'Image: '}
            {imageStatus.width}×{imageStatus.height}px
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            {isPostimg && !notice && onRetryResolve && !isReadOnly && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '2px 8px', fontSize: compact ? '0.72rem' : '0.74rem' }}
                onClick={onRetryResolve}
                title="Check if a higher-resolution original version exists on Postimg"
              >
                <RefreshCw size={11} />
                <span>Check Full-Res</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '2px 8px', fontSize: compact ? '0.72rem' : '0.74rem' }}
              disabled={isReadOnly}
              onClick={() =>
                onMatchAspectRatio({
                  width: imageStatus.width,
                  height: imageStatus.height,
                })
              }
            >
              {compact ? 'Match Aspect Ratio' : 'Match Canvas Aspect Ratio'}
            </button>
          </div>
        </div>
        {notice && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '0.72rem',
              color: '#34d399',
            }}
          >
            <CheckCircle2 size={12} />
            <span>{notice}</span>
          </div>
        )}
      </div>
    );
  }

  if (matchesCurrentUrl && imageStatus.state === 'loading') {
    return (
      <div
        style={{
          marginTop: compact ? '4px' : '6px',
          fontSize: compact ? '0.73rem' : '0.76rem',
          color: 'var(--text-muted)',
        }}
      >
        Checking image...
      </div>
    );
  }

  if (resolveError) {
    return (
      <div
        role="alert"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          marginTop: compact ? '4px' : '6px',
          padding: '5px 8px',
          borderRadius: '6px',
          backgroundColor: 'rgba(245, 158, 11, 0.12)',
          border: '1px solid rgba(245, 158, 11, 0.38)',
          fontSize: compact ? '0.72rem' : '0.75rem',
          color: '#fbbf24',
        }}
      >
        <AlertTriangle size={13} style={{ flexShrink: 0 }} />
        <span>{resolveError}</span>
      </div>
    );
  }

  return null;
};
