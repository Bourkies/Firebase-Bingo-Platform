import React, { useEffect, useMemo, useState } from 'react';
import { Lock, PlusCircle, RotateCcw, ShieldAlert, Unlock } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useUIStore } from '../../stores/uiStore';
import { useEventSubscriptionScope } from '../../hooks/useEventSubscriptionScope';
import { HelpTip } from '../../components/ui/HelpTip';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { TeamColorSwatch } from '../../components/ui/TeamSwatch';
import { resolveEventBoards } from '../../domain/conditions';
import { resolveTeamColors } from '../../domain/teamColors';
import {
  createScoreAdjustment,
  revokeScoreAdjustment,
} from '../../services/firestore/adjustments';
import { setTeamAccessOverride } from '../../services/firestore/board';
import { recalculateTeamProgress } from '../../services/firestore/submission';
import type {
  ScoreAdjustment,
  ScoreAdjustmentScope,
  TeamAccessDoc,
} from '../../types';

export interface ScoreAdjustmentsTabProps {
  eventId: string;
  useUtc: boolean;
  canManageAdjustments: boolean;
  isEventAdmin: boolean;
  isArchived: boolean;
  isOffline: boolean;
  isPreviewReadOnly?: boolean;
  onActiveCountChange?: (count: number) => void;
}

function formatDateTime(ts: number | null | undefined, useUtc: boolean): string {
  if (!ts) return 'N/A';
  const d = new Date(ts);
  return useUtc ? d.toUTCString() : d.toLocaleString();
}

export const ScoreAdjustmentsTab: React.FC<ScoreAdjustmentsTabProps> = ({
  eventId,
  useUtc,
  canManageAdjustments,
  isEventAdmin,
  isArchived,
  isOffline,
  isPreviewReadOnly = false,
  onActiveCountChange,
}) => {
  const userProfile = useAuthStore((s) => s.userProfile);
  const config = useEventStore((s) => s.config);
  const teams = useTeamStore((s) => s.teams);
  const adjustments = useTeamStore((s) => s.adjustments);
  const teamAccessByTeam = useTeamStore((s) => s.teamAccessByTeam);
  const ensureTeamAccessSubscription = useTeamStore((s) => s.ensureTeamAccessSubscription);
  const addToast = useUIStore((s) => s.addToast);
  const subscriptionScope = useEventSubscriptionScope();

  const boards = useMemo(
    () => resolveEventBoards(config.boards, config.boardTitle || 'Main Board'),
    [config.boards, config.boardTitle]
  );
  const isMultiBoard = boards.length > 1;
  const teamList = useMemo(() => Object.values(teams), [teams]);
  const boardTitleById = useMemo(
    () => new Map(boards.map((b) => [b.id, b.title || b.id])),
    [boards]
  );

  // Adjustments ledger (lifted in teamStore)
  const [filterTeamId, setFilterTeamId] = useState<string>('all');
  const [showRevoked, setShowRevoked] = useState<boolean>(false);

  // Create form state
  const [teamId, setTeamId] = useState<string>('');
  const [scope, setScope] = useState<ScoreAdjustmentScope>('event');
  const [boardId, setBoardId] = useState<string>('');
  const [deltaStr, setDeltaStr] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Revoke modal state
  const [revokeTarget, setRevokeTarget] = useState<ScoreAdjustment | null>(null);
  const [revokeReason, setRevokeReason] = useState<string>('');
  const [revoking, setRevoking] = useState<boolean>(false);

  // Manual Board Access Overrides (Event Admin + multi-board only)
  const [overrideTeamId, setOverrideTeamId] = useState<string>('');
  const [savingOverride, setSavingOverride] = useState<boolean>(false);

  useEffect(() => {
    if (onActiveCountChange) {
      onActiveCountChange(adjustments.filter((a) => !a.isRevoked).length);
    }
  }, [adjustments, onActiveCountChange]);

  useEffect(() => {
    if (!teamId && teamList.length > 0) {
      setTeamId(teamList[0].id);
    }
    if (!overrideTeamId && teamList.length > 0) {
      setOverrideTeamId(teamList[0].id);
    }
  }, [teamList, teamId, overrideTeamId]);

  useEffect(() => {
    if (!isMultiBoard) {
      setScope('event');
    } else if (!boardId && boards.length > 0) {
      setBoardId(boards[0].id);
    }
  }, [isMultiBoard, boards, boardId]);

  const canSubscribeOverrideTeamAccess =
    isEventAdmin &&
    isMultiBoard &&
    subscriptionScope.canSubscribeTeamAccess(overrideTeamId);

  useEffect(() => {
    if (!canSubscribeOverrideTeamAccess || !overrideTeamId) {
      return;
    }
    ensureTeamAccessSubscription(eventId, overrideTeamId);
  }, [canSubscribeOverrideTeamAccess, eventId, overrideTeamId, ensureTeamAccessSubscription]);

  const teamAccess: TeamAccessDoc | null =
    canSubscribeOverrideTeamAccess && overrideTeamId
      ? (teamAccessByTeam[overrideTeamId] ?? null)
      : null;

  const filteredAdjustments = useMemo(() => {
    return adjustments.filter((adj) => {
      if (!showRevoked && adj.isRevoked) return false;
      if (filterTeamId !== 'all' && adj.teamId !== filterTeamId) return false;
      return true;
    });
  }, [adjustments, showRevoked, filterTeamId]);

  const blockIfPreview = (): boolean => {
    if (!isPreviewReadOnly) return false;
    addToast({
      type: 'info',
      title: 'Preview Mode',
      message: 'No changes were saved while in View As preview mode.',
    });
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageAdjustments || !userProfile) return;
    if (blockIfPreview()) return;

    const delta = Number(deltaStr);
    if (!teamId) {
      setFormError('Please select a team.');
      return;
    }
    if (!deltaStr.trim() || !Number.isFinite(delta) || delta === 0) {
      setFormError('Enter a non-zero number (e.g., 5 for bonus or -5 for penalty).');
      return;
    }
    if (Math.abs(delta) > 100000) {
      setFormError('Points delta must be between -100,000 and 100,000.');
      return;
    }
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setFormError('A reason is required for every score adjustment.');
      return;
    }
    if (scope === 'board' && !boardId) {
      setFormError('Select a board for a board-scoped adjustment.');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      await createScoreAdjustment({
        eventId,
        teamId,
        scope,
        boardId: scope === 'board' ? boardId : null,
        delta,
        reason: trimmedReason,
        actor: {
          uid: userProfile.uid,
          displayName: userProfile.displayName,
        },
      });

      try {
        await recalculateTeamProgress(eventId, teamId);
      } catch (recalcErr) {
        addToast({
          type: 'warning',
          title: 'Adjustment Saved (Recalc Pending)',
          message:
            recalcErr instanceof Error
              ? recalcErr.message
              : 'Score adjustment recorded; progress recalculation will sync shortly.',
        });
      }

      addToast({
        type: 'success',
        title: delta > 0 ? 'Bonus Applied' : 'Penalty Applied',
        message: `${delta > 0 ? `+${delta}` : delta} pts applied to ${teams[teamId]?.name || teamId}.`,
      });
      setDeltaStr('');
      setReason('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not apply adjustment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget || !userProfile || !canManageAdjustments) return;
    if (blockIfPreview()) return;
    setRevoking(true);
    try {
      await revokeScoreAdjustment({
        eventId,
        adjId: revokeTarget.id,
        actor: {
          uid: userProfile.uid,
          displayName: userProfile.displayName,
        },
        revokeReason: revokeReason.trim() || null,
      });
      try {
        await recalculateTeamProgress(eventId, revokeTarget.teamId);
      } catch {
        // Non-fatal: Cloud Function trigger also recalculates standings
      }
      addToast({
        type: 'success',
        title: 'Adjustment Revoked',
        message: `Revoked ${revokeTarget.delta > 0 ? `+${revokeTarget.delta}` : revokeTarget.delta} pts from ${teams[revokeTarget.teamId]?.name || revokeTarget.teamId}.`,
      });
      setRevokeTarget(null);
      setRevokeReason('');
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Revoke Failed',
        message: err instanceof Error ? err.message : 'Could not revoke adjustment.',
      });
    } finally {
      setRevoking(false);
    }
  };

  const handleOverrideChange = async (
    targetBoardId: string,
    mode: 'auto' | 'force_unlock' | 'force_lock'
  ) => {
    if (!isEventAdmin || !overrideTeamId || isArchived || isOffline) return;
    if (blockIfPreview()) return;
    const prevUnlocked = (teamAccess?.manualUnlockedBoardIds || []).filter(
      (id) => id !== targetBoardId
    );
    const prevLocked = (teamAccess?.manualLockedBoardIds || []).filter(
      (id) => id !== targetBoardId
    );
    const nextUnlocked =
      mode === 'force_unlock' ? [...prevUnlocked, targetBoardId] : prevUnlocked;
    const nextLocked =
      mode === 'force_lock' ? [...prevLocked, targetBoardId] : prevLocked;

    setSavingOverride(true);
    try {
      await setTeamAccessOverride(eventId, overrideTeamId, {
        manualUnlockedBoardIds: nextUnlocked,
        manualLockedBoardIds: nextLocked,
      });
      addToast({
        type: 'success',
        title: 'Board Override Saved',
        message: `Updated ${boardTitleById.get(targetBoardId) || targetBoardId} for ${teams[overrideTeamId]?.name || overrideTeamId}.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Override Failed',
        message: err instanceof Error ? err.message : 'Could not update board override.',
      });
    } finally {
      setSavingOverride(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Create Adjustment Form */}
      <form
        className="card"
        onSubmit={handleSubmit}
        aria-labelledby="create-adjustment-heading"
        noValidate
        style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2 id="create-adjustment-heading" style={{ fontSize: '1.08rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <PlusCircle size={18} />
            <span>Add Manual Bonus / Penalty</span>
            <HelpTip
              label="About Score Adjustments"
              text="Audited point adjustments for daily bounties, trivia, or rule penalties. Board-scoped adjustments also affect unlock thresholds; event-scoped adjustments affect total score only."
            />
          </h2>
          {!canManageAdjustments && (
            <span className="badge badge-locked">
              {isArchived ? 'Archived (Read-Only)' : isOffline ? 'Offline (Read-Only)' : 'Read-Only'}
            </span>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '0.9rem',
            alignItems: 'start',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label htmlFor="adj-team" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Team <span aria-hidden="true">*</span>
            </label>
            <select
              id="adj-team"
              name="teamId"
              className="input"
              required
              disabled={!canManageAdjustments || submitting}
              value={teamId}
              onChange={(e) => {
                setTeamId(e.target.value);
                setFormError(null);
              }}
            >
              {teamList.length === 0 && <option value="">No teams yet</option>}
              {teamList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label htmlFor="adj-delta" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Points Delta <span aria-hidden="true">*</span>
              <HelpTip
                label="About Points Delta"
                text="Use a positive number (e.g. 5) for a bonus or a negative number (e.g. -5) for a penalty. Totals are clamped at 0."
              />
            </label>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                id="adj-delta"
                name="delta"
                type="number"
                step="any"
                required
                className="input"
                placeholder="e.g. 5 or -3"
                disabled={!canManageAdjustments || submitting}
                aria-invalid={Boolean(formError && (!deltaStr.trim() || Number(deltaStr) === 0))}
                value={deltaStr}
                onChange={(e) => {
                  setDeltaStr(e.target.value);
                  setFormError(null);
                }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!canManageAdjustments || submitting}
                onClick={() => {
                  setDeltaStr('5');
                  setFormError(null);
                }}
                style={{ padding: '0 10px', fontSize: '0.78rem', color: '#34d399' }}
              >
                +5
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!canManageAdjustments || submitting}
                onClick={() => {
                  setDeltaStr('-5');
                  setFormError(null);
                }}
                style={{ padding: '0 10px', fontSize: '0.78rem', color: '#f87171' }}
              >
                -5
              </button>
            </div>
          </div>

          {isMultiBoard && (
            <fieldset
              style={{
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
                padding: '6px 10px',
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <legend style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', padding: '0 4px' }}>
                Scope
              </legend>
              <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="adjScope"
                    value="event"
                    checked={scope === 'event'}
                    disabled={!canManageAdjustments || submitting}
                    onChange={() => setScope('event')}
                  />
                  <span>Overall Event</span>
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="adjScope"
                    value="board"
                    checked={scope === 'board'}
                    disabled={!canManageAdjustments || submitting}
                    onChange={() => setScope('board')}
                  />
                  <span>Specific Board</span>
                </label>
              </div>
            </fieldset>
          )}

          {isMultiBoard && scope === 'board' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="adj-board" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Target Board <span aria-hidden="true">*</span>
              </label>
              <select
                id="adj-board"
                name="boardId"
                className="input"
                required
                disabled={!canManageAdjustments || submitting}
                value={boardId}
                onChange={(e) => {
                  setBoardId(e.target.value);
                  setFormError(null);
                }}
              >
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.order + 1}. {b.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label htmlFor="adj-reason" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Reason <span aria-hidden="true">*</span>
              <HelpTip
                label="About Reason"
                text="Shown to the team in their score breakdown and stored permanently in the audit log."
              />
            </label>
            <input
              id="adj-reason"
              name="reason"
              type="text"
              maxLength={500}
              required
              className="input"
              placeholder="e.g. Daily bounty winner — Too Clever"
              disabled={!canManageAdjustments || submitting}
              aria-invalid={Boolean(formError && !reason.trim())}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setFormError(null);
              }}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={!canManageAdjustments || submitting || teamList.length === 0}
          >
            <PlusCircle size={15} />
            <span>{submitting ? 'Applying...' : 'Apply Adjustment'}</span>
          </button>
        </div>

        {formError && (
          <div role="alert" style={{ fontSize: '0.82rem', color: '#f87171', fontWeight: 600 }}>
            {formError}
          </div>
        )}
      </form>

      {/* Adjustments Ledger */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <h2 style={{ fontSize: '1.08rem', margin: 0 }}>
            Adjustments Ledger ({filteredAdjustments.length})
          </h2>

          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="input"
              style={{ width: 'auto', minWidth: '160px' }}
              value={filterTeamId}
              onChange={(e) => setFilterTeamId(e.target.value)}
              aria-label="Filter adjustments by team"
            >
              <option value="all">All Teams</option>
              {teamList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showRevoked}
                onChange={(e) => setShowRevoked(e.target.checked)}
              />
              <span>Show Revoked</span>
            </label>
          </div>
        </div>

        {filteredAdjustments.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            No score adjustments match your filters.
          </div>
        ) : (
          <div className="table-scroll-region" role="region" aria-label="Score adjustments ledger">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                  <th style={{ padding: '8px' }}>Team</th>
                  <th style={{ padding: '8px' }}>Delta</th>
                  <th style={{ padding: '8px' }}>Scope</th>
                  <th style={{ padding: '8px' }}>Reason</th>
                  <th style={{ padding: '8px' }}>Issued By</th>
                  <th style={{ padding: '8px' }}>Status</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredAdjustments.map((adj) => {
                  const team = teams[adj.teamId];
                  const colors = resolveTeamColors(team);
                  return (
                    <tr
                      key={adj.id}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        opacity: adj.isRevoked ? 0.6 : 1,
                      }}
                    >
                      <td style={{ padding: '10px 8px' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <TeamColorSwatch primary={colors.primary} secondary={colors.secondary} size={14} />
                          <span>{team?.name || adj.teamId}</span>
                        </span>
                      </td>
                      <td style={{ padding: '10px 8px', fontWeight: 700, color: adj.delta > 0 ? '#34d399' : '#f87171' }}>
                        {adj.delta > 0 ? `+${adj.delta}` : adj.delta} pts
                      </td>
                      <td style={{ padding: '10px 8px', color: 'var(--text-secondary)' }}>
                        {adj.scope === 'board' && adj.boardId
                          ? boardTitleById.get(adj.boardId) || adj.boardId
                          : 'Overall'}
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <div>{adj.reason}</div>
                        {adj.isRevoked && adj.revokeReason && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Revoked: {adj.revokeReason}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                        <div>{adj.actorName}</div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          {formatDateTime(adj.createdAt, useUtc)}
                        </div>
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        {adj.isRevoked ? (
                          <span className="badge badge-locked">Revoked</span>
                        ) : (
                          <span className="badge badge-verified">Active</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                        {!adj.isRevoked && canManageAdjustments && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                            onClick={() => {
                              setRevokeTarget(adj);
                              setRevokeReason('');
                            }}
                          >
                            <RotateCcw size={13} />
                            <span>Revoke</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Event Admin Only: Manual Board Access Overrides (Multi-Board only) */}
      {isEventAdmin && isMultiBoard && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <h2 style={{ fontSize: '1.08rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldAlert size={18} color="var(--warning)" />
              <span>Manual Board Access Overrides</span>
              <HelpTip
                label="About Manual Board Overrides"
                text="Event Admin override for special exceptions or DQs. Force-Lock always takes precedence over automatic unlock conditions and Force-Unlock."
              />
            </h2>

            <select
              className="input"
              style={{ width: 'auto', minWidth: '180px' }}
              value={overrideTeamId}
              onChange={(e) => setOverrideTeamId(e.target.value)}
              aria-label="Select team for manual board overrides"
            >
              {teamList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
            {boards.slice(1).map((board) => {
              const isManualLocked = Boolean(teamAccess?.manualLockedBoardIds?.includes(board.id));
              const isManualUnlocked = Boolean(teamAccess?.manualUnlockedBoardIds?.includes(board.id));
              const isEffectiveUnlocked = Boolean(teamAccess?.unlockedBoardIds?.includes(board.id));
              const currentMode: 'auto' | 'force_unlock' | 'force_lock' = isManualLocked
                ? 'force_lock'
                : isManualUnlocked
                  ? 'force_unlock'
                  : 'auto';

              return (
                <div
                  key={board.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface-elevated)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                    <strong style={{ fontSize: '0.88rem' }}>
                      {board.order + 1}. {board.title}
                    </strong>
                    <span className={`badge ${isEffectiveUnlocked ? 'badge-verified' : 'badge-locked'}`}>
                      {isEffectiveUnlocked ? <Unlock size={11} /> : <Lock size={11} />}
                      <span style={{ marginLeft: '4px' }}>
                        {isEffectiveUnlocked ? 'Unlocked' : 'Locked'}
                      </span>
                    </span>
                  </div>

                  <select
                    className="input"
                    disabled={savingOverride || isArchived || isOffline}
                    value={currentMode}
                    aria-label={`Override for ${board.title}`}
                    onChange={(e) =>
                      handleOverrideChange(
                        board.id,
                        e.target.value as 'auto' | 'force_unlock' | 'force_lock'
                      )
                    }
                  >
                    <option value="auto">Automatic (Follow Conditions)</option>
                    <option value="force_unlock">Force Unlock</option>
                    <option value="force_lock">Force Lock</option>
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Revoke Confirmation Modal */}
      <ModalDialog
        isOpen={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revoke Score Adjustment"
        maxWidth="460px"
      >
        {revokeTarget && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Revoke{' '}
              <strong>
                {revokeTarget.delta > 0 ? `+${revokeTarget.delta}` : revokeTarget.delta} pts
              </strong>{' '}
              from <strong>{teams[revokeTarget.teamId]?.name || revokeTarget.teamId}</strong>? The
              entry remains in the audit ledger as revoked.
            </p>
            <div>
              <label htmlFor="revoke-reason" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Revoke Reason (Optional)
              </label>
              <input
                id="revoke-reason"
                type="text"
                maxLength={500}
                className="input"
                placeholder="e.g. Entered in error"
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setRevokeTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={revoking}
                onClick={handleConfirmRevoke}
              >
                <RotateCcw size={14} />
                <span>{revoking ? 'Revoking...' : 'Confirm Revoke'}</span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
