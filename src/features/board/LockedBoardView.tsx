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
      <span
        className="badge badge-locked"
        style={{
          gap: '8px',
          padding: '6px 14px',
          fontSize: '0.84rem',
        }}
      >
        <Lock size={15} />
        <span>{displayTitle} — Locked</span>
      </span>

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

      <div style={{ maxWidth: '540px', width: '100%' }}>
        <h3 style={{ margin: '0 0 0.6rem 0', fontSize: '1.15rem' }}>
          Complete these requirements to unlock
        </h3>

        {evalResult.groups.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.88rem' }}>
            This board is currently locked by event organizers.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', textAlign: 'left' }}>
            {evalResult.groups.map((group, gIdx) => {
              const doneCount = group.clauses.filter((c) => c.satisfied).length;
              return (
                <div
                  key={gIdx}
                  style={{
                    padding: '0.9rem 1rem',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-surface-elevated)',
                    border: `1px solid ${group.satisfied ? 'var(--status-verified-border)' : 'var(--border-subtle)'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.7rem',
                  }}
                >
                  {evalResult.groups.length > 1 && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <span
                        className={`badge ${
                          group.satisfied
                            ? 'badge-verified'
                            : gIdx === 0
                              ? 'badge-submitted'
                              : 'badge-unlocked'
                        }`}
                      >
                        {gIdx === 0 ? 'All Required' : 'Or Alternative'}
                      </span>
                      <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                        {doneCount} of {group.clauses.length} done
                      </span>
                    </div>
                  )}

                  {group.clauses.map((clause, cIdx) => {
                    const hasNumericProgress = clause.targetValue > 1;
                    const clampedCurrent = Math.max(0, Math.min(clause.currentValue, clause.targetValue));
                    const pct = hasNumericProgress
                      ? Math.round((clampedCurrent / clause.targetValue) * 100)
                      : 0;

                    return (
                      <div key={cIdx}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            fontSize: '0.88rem',
                            color: clause.satisfied ? 'var(--status-verified-text)' : 'var(--text-primary)',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0, fontWeight: 500 }}>
                            {clause.satisfied ? (
                              <CheckCircle2
                                size={16}
                                color="var(--status-verified-border)"
                                style={{ flexShrink: 0 }}
                              />
                            ) : (
                              <Circle
                                size={16}
                                color="var(--text-muted)"
                                style={{ flexShrink: 0 }}
                              />
                            )}
                            <span>{clause.label}</span>
                          </span>

                          {hasNumericProgress && (
                            <span
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.76rem',
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                                color: clause.satisfied
                                  ? 'var(--status-verified-text)'
                                  : 'var(--accent-primary)',
                              }}
                            >
                              {clause.satisfied
                                ? `${clause.targetValue}/${clause.targetValue} · Done`
                                : `${clause.currentValue}/${clause.targetValue} (${pct}%)`}
                            </span>
                          )}
                        </div>

                        {hasNumericProgress && (
                          <progress
                            className={`cond-progress${clause.satisfied ? ' cond-progress--done' : ''}`}
                            value={clampedCurrent}
                            max={clause.targetValue}
                            aria-label={clause.label}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
