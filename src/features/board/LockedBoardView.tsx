import React from 'react';
import { CheckCircle2, Circle, Lock } from 'lucide-react';
import type { ConditionEvalResult } from '../../domain/conditions';
import { formatVisibleBoardTitle } from '../../domain/visibilityProjection';
import type { BoardIndexEntry } from '../../types';

export interface LockedBoardViewProps {
  board: BoardIndexEntry;
  evalResult: ConditionEvalResult;
}

/**
 * Spoiler-safe locked board panel displayed when a team selects a board they have not unlocked.
 * Renders `censoredBoardImageUrl` only when explicitly provided — never shows real board artwork.
 */
export const LockedBoardView: React.FC<LockedBoardViewProps> = ({
  board,
  evalResult,
}) => {
  const displayTitle = formatVisibleBoardTitle(board, false);
  const censoredUrl = board.censoredBoardImageUrl?.trim() || null;
  const coverUrl = !board.hideTitleUntilUnlocked
    ? board.coverImageUrl?.trim() || null
    : null;

  return (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '1.25rem',
        padding: '2rem',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 14px',
          borderRadius: 'var(--radius-full)',
          backgroundColor: 'rgba(148, 163, 184, 0.14)',
          border: '1px solid var(--border-strong)',
          color: 'var(--text-secondary)',
          fontWeight: 700,
          fontSize: '0.85rem',
        }}
      >
        <Lock size={15} />
        <span>{displayTitle} — Locked</span>
      </div>

      {censoredUrl ? (
        <div
          style={{
            position: 'relative',
            width: '100%',
            maxWidth: '920px',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
            border: '1px solid var(--border-strong)',
          }}
        >
          <img
            src={censoredUrl}
            alt={`${displayTitle} preview`}
            style={{ width: '100%', display: 'block', maxHeight: '420px', objectFit: 'contain' }}
          />
        </div>
      ) : coverUrl ? (
        <img
          src={coverUrl}
          alt={`${displayTitle} cover`}
          style={{
            width: '100%',
            maxWidth: '480px',
            maxHeight: '220px',
            objectFit: 'cover',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-subtle)',
          }}
        />
      ) : null}

      <div style={{ maxWidth: '520px', width: '100%' }}>
        <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.15rem' }}>
          Complete these requirements to unlock
        </h3>

        {evalResult.groups.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.88rem' }}>
            This board is currently locked by event organizers.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', textAlign: 'left' }}>
            {evalResult.groups.map((group, gIdx) => (
              <div
                key={gIdx}
                style={{
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  border: `1px solid ${group.satisfied ? 'rgba(16, 185, 129, 0.45)' : 'var(--border-subtle)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                {evalResult.groups.length > 1 && (
                  <div
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      color: group.satisfied ? '#34d399' : 'var(--accent-primary)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    {gIdx === 0 ? 'All of:' : 'Or all of:'}
                  </div>
                )}

                {group.clauses.map((clause, cIdx) => (
                  <div
                    key={cIdx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '0.88rem',
                      color: clause.satisfied ? '#34d399' : 'var(--text-primary)',
                    }}
                  >
                    {clause.satisfied ? (
                      <CheckCircle2 size={16} color="#10b981" style={{ flexShrink: 0 }} />
                    ) : (
                      <Circle size={16} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                    )}
                    <span>{clause.label}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
